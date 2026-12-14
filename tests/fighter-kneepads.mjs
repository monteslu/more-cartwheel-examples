// Sweep the exported mesh through knee flexion. Looking straight down the
// bisector of the bend, the guard must stay outside the leg at its centre.
import assert from 'node:assert/strict';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const {json,acc} = readGlb(process.argv[2] ?? 'games/fighter/assets/models/grit.glb');
const skin = json.skins[0], nodes = json.nodes;
const layers = ['skin_skin','leather_harness','leather_pad','metal_metal'];
const meshes = json.meshes.flatMap(m=>m.primitives).flatMap(p=>{
  const name = json.materials[p.material].name, a = p.attributes;
  return layers.includes(name) ? [{name, pos:acc(a.POSITION), joints:acc(a.JOINTS_0),
    weights:acc(a.WEIGHTS_0), indices:acc(p.indices)}] : [];
});

for (const side of ['L','R']) {
  const joint = name=>skin.joints.findIndex(i=>nodes[i].name===name+side);
  const shin = joint('LowerLeg'), thigh = joint('UpperLeg');
  const bind = acc(skin.inverseBindMatrices);
  const x0 = -bind[16*shin+12], y0 = -bind[16*shin+13];
  let minimum = Infinity;
  for (let degrees=0; degrees<=120; degrees+=5) {
    const half = degrees*Math.PI/360, c = Math.cos(half), s = Math.sin(half);
    const depths = {};
    for (const {name,pos,joints,weights,indices} of meshes) {
      const points = [];
      for (let i=0;i<pos.length/3;i++) {
        const x = pos[i*3]-x0, y = pos[i*3+1]-y0, z = pos[i*3+2];
        if (Math.abs(x)>.07 || Math.abs(y)>.125 || z<0) continue;
        let w = 0;
        for (let j=4*i;j<4*i+4;j++) {
          if (joints[j]===shin) w += weights[j];
          else if (weights[j] && joints[j]!==thigh) w = NaN;
        }
        // Thigh and shin turn by opposite half angles in this frame.
        if (Number.isFinite(w)) points[i] = [x,y*c-z*s*(2*w-1),z*c+y*s*(2*w-1)];
      }
      for (let j=0;j<indices.length;j+=3) {
        const a = points[indices[j]], b = points[indices[j+1]], d = points[indices[j+2]];
        if (!a || !b || !d) continue;
        const cross = (u,v)=>u[0]*v[1]-u[1]*v[0];
        const u = cross(b,d), v = cross(d,a), w = cross(a,b), area = u+v+w;
        if (Math.abs(area)<1e-10 || Math.min(u/area,v/area,w/area)<-1e-5) continue;
        depths[name] = Math.max(depths[name] ?? -Infinity,(u*a[2]+v*b[2]+w*d[2])/area);
      }
    }
    for (let i=1;i<layers.length;i++) {
      const gap = depths[layers[i]]-depths[layers[i-1]];
      assert.ok(gap>.001,side+' '+degrees+'° '+layers[i]+' clearance '+gap);
      minimum = Math.min(minimum,gap);
    }
  }
  console.log(side,'0–120° minimum centre clearance',(minimum*1000).toFixed(2),'mm');
}
