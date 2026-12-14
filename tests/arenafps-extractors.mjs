// Run under with-gpu-suite.mjs. Follow the Terraces extractors with a
// return to Foundry. Check both axes after the shared mesh changes size.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readImage } from '../deps/cartwheel-engine/tools/lib/png.mjs';
import { romdev } from './lib/romdev.mjs';

function motion(a,b,cx) {
  let count = 0, changed = 0;
  for (let y=0; y<a.h; y++) for (let x=0; x<a.w; x++) {
    const r = Math.hypot(x-cx*a.w, y-.5*a.h)/a.h;
    if (r < .038 || r > .098) continue;
    const i = (y*a.w+x)*4;
    const delta = Math.abs(a.rgba[i]-b.rgba[i])+Math.abs(a.rgba[i+1]-b.rgba[i+1])+Math.abs(a.rgba[i+2]-b.rgba[i+2]);
    if (delta > 26) changed++;
    count++;
  }
  return changed/count;
}

const rd = romdev({ session:'arena-vents-'+process.pid });
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const dir = resolve('out/arena-vents',gpu);
    mkdirSync(dir,{recursive:true});
    const loaded = await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'),gpu,{
      preferredSize:{width:1280,height:720},deterministicSeed:1,deterministicStepMs:1000/60
    });
    assert.equal(loaded.gpu,gpu);
    await rd.step(240);
    for (const [map, cameras] of [
      [2, ['18,7.5,-22,18,7.5,-26']],
      [0, ['4,4.92,-20,4,4.92,-26', '-15.2,4.92,16,-21,4.92,16']]
    ]) {
      assert.ok((await rd.cmd('match '+map+' 0 1 1')).ok);
      await rd.step(60);
      assert.equal(await rd.read('game.arena'),map);
      assert.equal(await rd.read('level.rotors'),map===2 ? 16 : 8);
      for (const [i,camera] of cameras.entries()) {
        await rd.cmd('keyart at,'+camera+' 0');
        const shots = [20,35,55].map(frame=>({frame,shot:resolve(dir,[map,i,frame].join('-')+'.png')}));
        await rd.step(55,{looks:shots});
        const [a,...rest] = shots.map(({shot})=>readImage(shot));
        for (const b of rest) {
          const grille = motion(a,b,map===2 ? .268 : .32);
          const fans = (map===2 ? [.412,.588] : [.5]).map(cx=>motion(a,b,cx));
          console.log(gpu,map,i,{fans,grille});
          assert.ok(grille<.025,'fixed surroundings moved');
          assert.ok(fans.every(rate=>rate>.12),'rotor stationary');
        }
        for (const key of ['level.coplanar_left','cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(key),0,key);
      }
    }
  }
} catch(error) {
  console.error(error);
  await rd.bye(1);
}
await rd.bye(0);
