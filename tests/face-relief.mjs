// CPU check of the offline identity tables and the seams on both rigs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {faceField,fitDepth} from '../scripts/faces/relief.mjs';

const identities=new Set();
for (const [game,cast] of [
  ['fighter','bolt grit vex mara tempo crowd0 crowd1 crowd2 crowd3 crowd4 crowd5 crowd6 crowd7 crowd8'],
  ['brawler','rook dolly mika jet thug punk runner knifer bruiser thrower guard heckler creep foreman matron ringmaster colossus arthur'],
]) {
  const assets=new URL('../games/'+game+'/assets/',import.meta.url);
  const roots=readFileSync(new URL('roots.txt',assets),'utf8').split(/\r?\n/);
  assert(roots.includes('GNM-LICENSE.txt'));
  for(const name of cast.split(' ')) {
    const field=faceField(name);
    const id=createHash('sha256').update(field).digest('hex');
    assert(!identities.has(id),name+' reused another head');
    identities.add(id);
    assert(roots.includes('models/'+name+'.glb'));
    // The nose projects past the cheeks. The blink pivot, inner lip
    // and perimeter stay fixed for any incoming model depth.
    for (const [x,y] of [[0,-55],[15,-59],[-15,-59],[25,-65]])
      assert.equal(fitDepth(field,x,y,-5,true),-5,name+' upper lip');
    assert(fitDepth(field,0,-32,0)>fitDepth(field,35,-32,0)+3,name);
    for(const [x,y] of [[32,0],[-32,0],[0,-70],[65,0],[0,50],[0,-110]])
      assert.equal(fitDepth(field,x,y,-5),-5,name);
    for(let x=-65;x<=65;x+=2.7) for(let y=-110;y<=50;y+=3.1)
      assert(Math.abs(fitDepth(field,x,y,4)-4)<=10.011,name);
  }
}
console.log('ok',identities.size,'distinct faces, rig anchors, silhouette and displacement limits');
