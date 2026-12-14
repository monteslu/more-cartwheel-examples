// Read the exported hand meshes. Verify that nails travel with the
// last joint and that glove seams meet with identical skin weights.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const dir=process.argv[2] ?? 'games/fighter/assets/models';
for (const name of ['bolt','grit','vex','mara','tempo']) {
  const {json,acc}=readGlb(join(dir,name+'.glb'));
  const ids=json.skins[0].joints;
  const bones=ids.map(i=>json.nodes[i].name);
  const tips=new Map(), seams=new Map();
  for (const side of ['L','R']) {
    for (const f of ['Index','Middle','Ring','Pinky','Thumb']) {
      const thumb=f==='Thumb';
      const middle=bones.indexOf(f+(thumb?'':'2')+side);
      const end=bones.indexOf(f+(thumb?'2':'3')+side);
      assert.ok(end>=0 && json.nodes[ids[middle]]?.children?.includes(ids[end]),
        name+' missing joint '+f+side);
      tips.set(end,{middle,nail:0,pad:0,blend:0});
      seams.set(thumb?end:middle,new Map());
    }
  }
  for (const p of json.meshes.flatMap(m=>m.primitives)) {
    const mat=json.materials[p.material].name;
    const a=p.attributes, pos=acc(a.POSITION), J=acc(a.JOINTS_0), W=acc(a.WEIGHTS_0);
    for (let i=0;i<J.length;i+=4) {
      const tip=tips.get(J[i]);
      if (mat==='gloss_nail') {
        assert.ok(tip && W[i]>.999,name+' nail bound to wrong joint');
        tip.nail++;
        continue;
      }
      if (tip && W[i]>.999) tip.pad++;
      for (let k=i;k<i+2;k++) {
        const joint=tips.get(J[k]);
        if (joint && W[k]>.01 && W[k]<.99 && J[k===i ? i+1 : i]===joint.middle) joint.blend++;
      }
      // An opaque cuff and skin have separate primitives. Their final
      // loop must coincide exactly and follow the same joint on flexion.
      if (seams.has(J[i]) && W[i]>.999) {
        const loop=seams.get(J[i]), key=pos.slice(3*i/4,3*i/4+3).join(',');
        loop.set(key,(loop.get(key)??0) | (mat==='skin_skin'?1:2));
      }
    }
  }
  for (const [id,t] of tips) {
    const label=name+' '+bones[id];
    assert.ok(t.pad && t.blend,label+' rigid or missing pad');
    if (name!=='mara') assert.ok(t.nail,label+' missing nail');
  }
  if (['bolt','grit','vex'].includes(name)) for (const [id,loop] of seams) {
    const shared=[...loop.values()].filter(v=>v===3).length;
    assert.ok(shared>=10,name+' '+bones[id]+' incomplete cuff');
  }
  console.log(name,'both hands passed');
}
