// A loose bundle can look connected at rest and separate during a turn.
// Match each moving strand vertex to the surface carried by the same
// spring weights. The free ends can extend past the solid taper.
import assert from 'node:assert/strict';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const {json,acc} = readGlb(process.argv[2] ?? 'games/fighter/assets/models/mara.glb');
const bones = json.skins[0].joints.map(i => json.nodes[i].name);
const springLength = Math.hypot(...json.nodes.find(n => n.name === 'HairB').translation);
const core = [], strands = [];
for (const mesh of json.meshes) for (const p of mesh.primitives) {
  const name = json.materials[p.material].name;
  if (name !== 'hair_hairCard' && name !== 'hair_hair') continue;
  const a = p.attributes, pos = acc(a.POSITION), joint = acc(a.JOINTS_0), weight = acc(a.WEIGHTS_0);
  for (let i=0; i<pos.length/3; i++) {
    let root = 0, tip = 0;
    for (let k=i*4; k<i*4+4; k++) {
      if (bones[joint[k]] === 'HairA') root += weight[k];
      if (bones[joint[k]] === 'HairB') tip += weight[k];
    }
    if (root+tip > .01) (name === 'hair_hair' ? core : strands).push({
      root, tip, x: pos[i*3], y: pos[i*3+1], z: pos[i*3+2]
    });
  }
}

for (const group of [core,strands]) {
  assert.ok(group.some(v => v.root > .9), 'missing first spring');
  assert.ok(group.some(v => v.tip > .9), 'missing second spring');
}
let worst = 0, checked = 0;
for (const v of strands) {
  if (v.tip > .85) continue;
  let near = Infinity;
  for (const u of core) {
    // Scale weight differences by the rest length between the spring joints.
    near = Math.min(near, Math.hypot(u.x-v.x,u.y-v.y,u.z-v.z,springLength*(u.root-v.root),springLength*(u.tip-v.tip)));
  }
  worst = Math.max(worst,near);
  checked++;
}
console.log(checked, 'strand vertices, largest combined position and skinning error in mm', (1000*worst).toFixed(2));
assert.ok(checked && worst < .03, 'strand separated from the spring-driven ponytail');
