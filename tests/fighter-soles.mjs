// Verify the two points used by plant_feet against the actual exported
// tread. The outer ends are bevelled, so the contact points sit inboard.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readGlb } from '../games/fighter/tools/body-ratios.mjs';

const dir = process.argv[2] ?? 'games/fighter/assets/models';
for (const name of ['bolt','grit','vex','mara','tempo']) {
  const {json,acc} = readGlb(join(dir,name+'.glb'));
  const skin = json.skins[0], feet = new Map();
  for (const side of ['FootL','FootR']) {
    const index = skin.joints.findIndex(i=>json.nodes[i].name===side);
    assert.ok(index>=0,name+' missing '+side);
    feet.set(index,[]);
  }
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    if (!json.materials[p.material].name.endsWith('_sole')) continue;
    const a = p.attributes, pos = acc(a.POSITION), joints = acc(a.JOINTS_0), weights = acc(a.WEIGHTS_0);
    for (let i=0; i<pos.length/3; i++) {
      const foot = feet.get(joints[4*i]);
      assert.ok(foot && weights[4*i]===1,name+' tread must follow one foot');
      foot.push([pos[3*i+2],pos[3*i+1]]);
    }
  }
  const length = name==='tempo' ? 1.14 : 1.12;
  for (const points of feet.values()) {
    const bottom = z => Math.min(...points.filter(([p])=>Math.abs(p-z*length)<.001).map(([,y])=>y));
    for (const z of [-.083,.198])
      assert.ok(Math.abs(bottom(z)+.004)<.0005,name+' missing mat contact at '+z);
    assert.ok(Math.abs(bottom(-.104)-.005)<.0005,name+' heel bevel');
    assert.ok(Math.abs(bottom(.232)-.006)<.0005,name+' toe bevel');
    assert.ok(points.every(([,y])=>y>=-.0045),name+' tread below mat');
    const rise = bottom(.015)+.004;
    assert.ok(rise>.003 && rise<.025,name+' arch profile');
  }
  console.log(name,'both contact patches match the rig on both feet');
}
