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
    assert.equal(a.type, size === 3 ? 'VEC3' : 'VEC4')
    assert.equal(view.byteStride ?? size * width, size * width)
    const offset = bytes.byteOffset + end + 8 + (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const ArrayType = width === 4 ? Float32Array : Uint8Array
    return new ArrayType(bytes.buffer, offset, a.count * size)
  }
  let vertices = 0, blended = 0
  for (const node of gltf.nodes) {
    if (node.mesh == null) continue
    const bones = gltf.skins[node.skin].joints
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
