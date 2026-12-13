// Grit's bare arms must share continuous skin with his chest. Weld only
// coincident UV seams carrying the same bone influences in the export.
import assert from 'node:assert/strict';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const {json,acc} = readGlb(process.argv[2] ?? 'games/fighter/assets/models/grit.glb');
const skin = json.skins[0].joints.map(i=>json.nodes[i].name);
const vertices = new Map(), edges = new Map(), adjacent = [], labels = [];
const round = x => Math.round(x*1e5);
for (const mesh of json.meshes) for (const p of mesh.primitives) {
  if (json.materials[p.material].name !== 'skin_skin') continue;
  const a=p.attributes, xyz=acc(a.POSITION), joints=acc(a.JOINTS_0), weights=acc(a.WEIGHTS_0);
  const ids=[];
  for(let i=0;i<xyz.length/3;i++) {
    const influences=[];
    for(let k=4*i;k<4*i+4;k++) if(weights[k]>.0001)
      influences.push([skin[joints[k]],round(weights[k])]);
    const pos=xyz.slice(i*3,i*3+3), key=pos.map(round).join()+':'+influences.slice().sort().join();
    if(!vertices.has(key)) {
      vertices.set(key,adjacent.length);
      adjacent.push([]);
      labels.push({bone:influences[0][0],y:pos[1]});
    }
    ids.push(vertices.get(key));
  }
  const idx=acc(p.indices);
  for(let i=0;i<idx.length;i+=3) for(let j=0;j<3;j++) {
    const u=ids[idx[i+j]], v=ids[idx[i+(j+1)%3]];
    adjacent[u].push(v);
    const key=Math.min(u,v)+','+Math.max(u,v);
    if(!edges.has(key)) edges.set(key,[]);
    edges.get(key).push(u);
  }
}
const start=labels.findIndex((v,i)=>v.bone==='Chest' && adjacent[i].length);
assert.ok(start>=0);
// The Set iterator visits every newly reached neighbour.
const body=new Set([start]);
for(const i of body) for(const v of adjacent[i]) body.add(v);
const bones=new Set(Array.from(body,i=>labels[i].bone));
for(const side of ['L','R']) assert.ok(bones.has('LowerArm'+side),'detached arm '+side);
let paired=0;
for(const [key,uses] of edges) {
  const [a,b]=key.split(',').map(Number);
  if(!body.has(a) || ![a,b].every(i=>labels[i].y>1.29 && labels[i].y<1.59)) continue;
  paired++;
  assert.notEqual(a,b,'collapsed edge '+key);
  assert.deepEqual(uses.sort((u,v)=>u-v),[a,b],'open or reversed shoulder edge '+key);
}
assert.ok(paired>0,'no shoulder edges found');
console.log('Grit chest and both arms connected, shoulder edges paired');
