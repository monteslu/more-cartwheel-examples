// Both belt tails should bend independently. Check the actual exported
// skin, including the two red stripes stitched onto each free end.
import assert from 'node:assert/strict';
import {readGlb} from '../games/fighter/tools/body-ratios.mjs';

const {json,acc} = readGlb(process.argv[2] ?? 'games/fighter/assets/models/bolt.glb');
const joints = json.skins[0].joints;
const bones = joints.map(i=>json.nodes[i].name);
for (const side of ['L','R']) {
  const chain = ['Hips','Obi'+side,'ObiMid'+side,'ObiEnd'+side];
  const ids = chain.map(name=>joints[bones.indexOf(name)]);
  for (let i=1;i<ids.length;i++)
    assert.ok(json.nodes[ids[i-1]].children.includes(ids[i]), 'missing '+chain[i]);

  let tied = 0, bend = 0, tip = 0, trim = 0;
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    const a = p.attributes, skin = acc(a.JOINTS_0), weights = acc(a.WEIGHTS_0);
    for (let i=0;i<skin.length;i+=4) {
      const w = {};
      for (let j=i;j<i+4;j++) if (weights[j]>.0001) w[bones[skin[j]]] = weights[j];
      const upper = w[chain[1]] || 0, lower = w[chain[2]] || 0;
      if (!(upper+lower)) continue;
      assert.ok(Math.abs((w.Hips || 0)+upper+lower-1)<.001, 'tail follows an unrelated joint');
      if (json.materials[p.material].name==='cloth_band') {
        assert.ok(lower>.99, 'rank stripe separated from belt end');
        trim++;
      } else {
        if (upper && w.Hips) tied++;
        if (upper && lower) bend++;
        if (lower>.99) tip++;
      }
    }
  }
  assert.ok(tied && bend && tip && trim, 'incomplete obi skin on '+side);
  console.log(side,{tied,bend,tip,trim});
}
