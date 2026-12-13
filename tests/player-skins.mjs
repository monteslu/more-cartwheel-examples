// node tests/player-skins.mjs
// Verify all mesh levels. A single loose vertex can spike out of a bent sleeve.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const rosters = {
  'fighter/assets': ['bolt', 'grit', 'mara', 'vex', 'tempo', ...Array.from({length: 9}, (_, i) => 'crowd' + i)],
  'brawler/assets': ['dolly', 'jet', 'mika', 'rook'],
  arenafps: ['soldier_a', 'soldier_b']
}
for (const [dir, names] of Object.entries(rosters)) for (const name of names) {
  const file = new URL('../games/' + dir + '/models/' + name + '.glb', import.meta.url)
  const bytes = readFileSync(file)
  const end = 20 + bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.subarray(20, end))
  // The three exporters use packed u8 joint indices and float weights.
  function data(index, type, size) {
    const a = gltf.accessors[index]
    const view = gltf.bufferViews[a.bufferView]
    const width = type === 5126 ? 4 : 1
    assert.equal(a.componentType, type)
    assert.equal(a.type, `VEC${size}`)
    assert.equal(view.byteStride ?? size * width, size * width)
    const offset = bytes.byteOffset + end + 8 + (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const ArrayType = width === 4 ? Float32Array : Uint8Array
    return new ArrayType(bytes.buffer, offset, a.count * size)
  }
  if (dir === 'fighter/assets' && !name.startsWith('crowd')) {
    // The lower part of this texture contains the hollow under the
    // jaw. Keep the limb islands in the unshaded half of the atlas.
    const body = gltf.nodes.find(n => n.name === 'Body')
    const skin = gltf.meshes[body.mesh].primitives.find(p => gltf.materials[p.material].name === 'skin_skin')
    const tex = gltf.materials[skin.material].pbrMetallicRoughness.baseColorTexture.index
    assert.equal(gltf.images[gltf.textures[tex].source].name, 'fighter_skin_c.png', name)
    const uv = data(skin.attributes.TEXCOORD_0, 5126, 2)
    const joint = data(skin.attributes.JOINTS_0, 5121, 4)
    const bones = gltf.skins[body.skin].joints.map(id => gltf.nodes[id].name)
    assert.equal(uv.length / 2, joint.length / 4, name)
    let throat = false
    for (let i=0; i<joint.length/4; i++) {
      const v = uv[2*i+1], bone = bones[joint[4*i]]
      assert.ok(v >= 0 && v <= 1, name + ' body UV wraps at ' + bone)
      if (bone === 'Neck' && v > .78) throat = true
      if (!['Neck','Head','Chest','Spine','Hips','Belly'].includes(bone))
        assert.ok(v < .5, name + ' limb samples the neck shadow at ' + bone)
    }
    assert.ok(throat, name + ' neck shadow missing')
    // chars.c drives these expressions by name. A retopologized head must
    // still move for every target, including targets limited to the brows.
    const expressions = ['blink', 'browUp', 'browDown', 'browPinch', 'squint', 'smile', 'snarl', 'shout', 'wince', 'ko', 'jawOpen']
    const head = gltf.meshes.find(m => m.extras?.targetNames)
    assert.ok(head, name + ' missing facial morphs')
    const labels = head.extras.targetNames
    for (const expression of expressions) {
      const index = labels.indexOf(expression)
      const context = name + ' ' + expression
      assert.ok(index >= 0, context)
      let moves = false
      for (const primitive of head.primitives) {
        const target = primitive.targets[index]
        for (const channel of ['POSITION', 'NORMAL']) {
          const delta = data(target[channel], 5126, 3)
          assert.equal(delta.length, gltf.accessors[primitive.attributes.POSITION].count * 3, context)
          assert.ok(delta.every(Number.isFinite), context)
          if (channel === 'POSITION' && delta.some(v => Math.abs(v) > 1e-6)) moves = true
        }
      }
      assert.ok(moves, context + ' is empty')
    }
  }
  let vertices = 0, blended = 0
  for (const node of gltf.nodes) {
    if (node.mesh == null) continue
    const bones = gltf.skins[node.skin].joints
    // The outer chains of Mara's open coat never cross the body's midline.
    // A wrapped angle can pin the narrow trim to the opposite hip.
    const hemSide = name === 'mara' && bones.map(id => {
      const joint = gltf.nodes[id].name
      return /^Skirt0_/.test(joint) ? -1 : /^Skirt4_/.test(joint) ? 1 : 0
    })
    assert.equal(gltf.accessors[gltf.skins[node.skin].inverseBindMatrices].count, bones.length)
    for (const { attributes: a } of gltf.meshes[node.mesh].primitives) {
      const p = data(a.POSITION, 5126, 3)
      const j = data(a.JOINTS_0, 5121, 4)
      const w = data(a.WEIGHTS_0, 5126, 4)
      assert.equal(j.length, w.length)
      assert.equal(p.length / 3, w.length / 4)
      assert.ok(p.every(Number.isFinite), name)
      for (let i = 0; i < w.length; i += 4) {
        let sum = 0, active = 0
        for (let k = i; k < i + 4; k++) {
          assert.ok(j[k] < bones.length && w[k] >= 0 && w[k] <= 1, name)
          if (hemSide && w[k] > .01 && hemSide[j[k]]) {
            assert.ok(p[i / 4 * 3] * hemSide[j[k]] > 0, 'coat edge weighted to the opposite hip')
          }
          sum += w[k]
          if (w[k] > 0.01) active++
        }
        assert.ok(Math.abs(sum - 1) < 0.0001, name)
        vertices++
        if (active > 1) blended++
      }
    }
  }
  assert.ok(blended > 0, name)
  console.log(name, vertices, 'vertices,', blended, 'weighted across joints')
}
