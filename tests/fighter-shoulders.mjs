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
      labels.push({influences,bone:influences[0][0],x:pos[0],y:pos[1],z:pos[2]});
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

// A watertight mesh can still have a flat shelf above the arm.
// In a narrow coronal slice the deltoid should crest over the joint,
// then curve down well before the widest part of the upper arm.
for (const side of [-1,1]) {
  const points = Array.from(body,i=>labels[i]).filter(v=>
    side*v.x>.21 && v.y>1.42 && Math.abs(v.z)<.018);
  const width = Math.max(...points.map(v=>side*v.x));
  const crown = Math.max(...points.map(v=>v.y));
  const edge = Math.max(...points.filter(v=>side*v.x>=.93*width).map(v=>v.y));
  const drop = crown-edge;
  assert.ok(drop>.014 && drop<.06, 'shoulder '+side+' drops '+drop+' m toward the arm');
  console.log('Shoulder',side,'outer curve',Math.round(drop*1000),'mm');
}

// Each corrective joint follows a fraction of the upper arm's local
// rotation, so both joints need the same parent and pivot.
const bind = acc(json.skins[0].inverseBindMatrices);
const chest = json.nodes.find(n=>n.name==='Chest');
for (const side of ['L','R']) {
  const joint = name => {
    const id = json.skins[0].joints[skin.indexOf(name+side)];
    assert.ok(chest.children.includes(id), name+side+' must follow Chest');
    return json.nodes[id];
  };
  const cap = joint('UpperArmCap');
  assert.deepEqual(cap.translation,joint('UpperArm').translation);
  assert.ok(bones.has(cap.name),cap.name+' must influence the shoulder');
  // A concentrated cap pulled the skin into a ridge during a double
  // flex. Require shared influence down the arm and a free cuff.
  const pivot = -bind[16*skin.indexOf(cap.name)+13];
  let peak=0, reach=0;
  for (const i of body) {
    const {influences,y}=labels[i];
    const weight=influences.find(([name])=>name===cap.name)?.[1] ?? 0;
    peak=Math.max(peak,weight/1e5);
    if (weight>5000) reach=Math.max(reach,pivot-y);
  }
  assert.ok(peak>.4 && peak<.75, cap.name+' peak weight '+peak);
  assert.ok(reach>.08 && reach<.12, cap.name+' reach '+reach+' m');
  console.log(cap.name,'peak',peak,'reach',Math.round(1000*reach),'mm');
}

// A high kick rotates the leg panels past the waistband. Check that
// their upper ends start under the leather on both sides in bind pose.
function positions(material) {
  const points = [];
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    if (json.materials[p.material].name !== material) continue;
    const xyz = acc(p.attributes.POSITION);
    for (let i=0;i<xyz.length;i+=3) points.push(xyz.slice(i,i+3));
  }
  assert.ok(points.length, 'missing '+material);
  return points;
}
const shorts = positions('leather_pants');
const waist = Math.max(...shorts.map(p=>p[1]));
const strap = positions('leather_belt').filter(p=>Math.abs(p[1]-waist)<.06);
for (const sign of [-1,1]) {
  const outside = pts => Math.max(...pts.map(p=>sign*p[0]));
  const rim = shorts.filter(p=>p[1]>=waist-.03);
  const cover = outside(strap)-outside(rim);
  assert.ok(Number.isFinite(cover) && cover>0 && cover<.04,
    'trunks should tuck inside the waistband, side '+sign+', clearance '+cover+' m');
  console.log('Waistband',sign,'lateral clearance',Math.round(cover*1000),'mm');
}
