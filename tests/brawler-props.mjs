// Exported contact geometry for level_props and sp_show in brawler/src/level.c.
// Coordinates are in metres, y up. The barrel also rolls about its local y axis.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const dir = process.argv[2] ?? 'games/brawler/assets/models';
function vertices(name) {
  const {json,acc} = readGlb(join(dir, name+'.glb'));
  const points = [];
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    const xyz = acc(p.attributes.POSITION);
    for (let i=0; i<xyz.length; i+=3) points.push([xyz[i],xyz[i+1],xyz[i+2]]);
  }
  return points;
}

for (const [name,height] of [['crate',.4545],['bin',.57],['barrel',.49]]) {
  const points = vertices(name);
  const low = Math.min(...points.map(p=>p[1]));
  assert.ok(Math.abs(low+height)<.00025, name+' ground offset '+(low+height));
  // One low point can hide a hovering wheel or the end of a strap.
  const feet = points.filter(p=>p[1]-low<.00025);
  for (const sx of [-1,1]) for (const sz of [-1,1])
    assert.ok(feet.some(([x,,z])=>sx*x>.16 && sz*z>.16), name+' missing support '+[sx,sz]);
  if (name !== 'barrel') continue;

  // Both ribs must contact throughout a roll. Allow the small chord
  // error of a 24-sided drum between successive samples of each ring.
  for (const side of [-1,1]) {
    const half = points.filter(p=>p[1]*side>0);
    for (let i=0; i<96; i++) {
      const angle = i*Math.PI/48, c = Math.cos(angle), s = Math.sin(angle);
      const radius = Math.max(...half.map(([x,,z])=>x*c+z*s));
      assert.ok(radius>=.3518 && radius<=.3551, 'drum radius '+radius+' at '+angle);
    }
  }
}
console.log('Crate and bin supports, upright drum and both rolling ribs passed');
