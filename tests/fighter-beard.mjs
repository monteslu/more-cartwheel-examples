// The goatee must leave the centre of Grit's mouth clear. Compare the
// upper edge of the hair with the bottom of the lower incisors in the
// same 32 mm strip, from rest to the shout rotation in chars.c.
import assert from 'node:assert/strict';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const {json,acc}=readGlb(process.argv[2] ?? 'games/fighter/assets/models/grit.glb');
const skin=json.skins[0], bind=acc(skin.inverseBindMatrices);
const jaw=skin.joints.findIndex(i=>json.nodes[i].name==='Jaw');
assert.ok(jaw>=0);
const [x,y,z]=Array.from(bind.slice(16*jaw+12,16*jaw+15),v=>-v);
const beard=[], teeth=[];
for (const p of json.meshes.flatMap(m=>m.primitives)) {
  const material=json.materials[p.material].name;
  if (material!=='hair_hair' && material!=='enamel_teeth') continue;
  const a=p.attributes, pos=acc(a.POSITION), joints=acc(a.JOINTS_0), weights=acc(a.WEIGHTS_0);
  for (let i=0;i<pos.length/3;i++) {
    const px=pos[3*i]-x, py=pos[3*i+1]-y, pz=pos[3*i+2]-z;
    if (Math.abs(px)>.016 || pz<.077) continue;
    let w=0;
    for (let k=i*4;k<i*4+4;k++) if (joints[k]===jaw) w+=weights[k];
    if (material==='hair_hair') {
      assert.ok(w>.99,'loose hair below lip');
      beard.push([py,pz]);
    } else if (w>.99) teeth.push([py,pz]);
  }
}
assert.ok(beard.length && teeth.length);
let minimum=Infinity;
for (let i=0;i<=12;i++) {
  const angle=.34*.45*i/12;
  const height=([y,z])=>Math.cos(angle)*y-Math.sin(angle)*z;
  minimum=Math.min(minimum,Math.min(...teeth.map(height))-Math.max(...beard.map(height)));
}
console.log('Grit minimum separation below teeth',(minimum*1000).toFixed(2),'mm');
assert.ok(minimum>.001,'beard reaches into the mouth');
