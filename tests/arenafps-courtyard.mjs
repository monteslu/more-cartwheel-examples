// Run under with-gpu-suite.mjs. Face the northwest village above the
// nearest roof. Sample inside the ridge, away from its silhouette.
// A featureless shaded cliff and a harsh noisy surface should both fail.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {readImage} from '../deps/cartwheel-engine/tools/lib/png.mjs';
import {romdev} from './lib/romdev.mjs';

function patch({w,h,rgba},x0,y0,x1,y1) {
  assert.equal(w,1920);
  assert.equal(h,1080);
  const light=i=>(rgba[i]*3+rgba[i+1]*6+rgba[i+2])/10;
  let mean=0, variation=0;
  for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
    const i=4*(w*y+x);
    mean+=light(i);
    variation+=Math.abs(light(i)-light(i-4));
  }
  const n=(x1-x0)*(y1-y0);
  return {mean:mean/n,variation:variation/n};
}

const rd=romdev({session:'courtyard-'+process.pid});
const dir=resolve('out/arena-courtyard');
mkdirSync(dir,{recursive:true});
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded=await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'),gpu,{
      preferredSize:{width:1920,height:1080},deterministicSeed:1,deterministicStepMs:1000/60
    });
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    assert.ok((await rd.cmd('match 1 1 0 1')).ok);
    await rd.step(40);
    assert.equal(await rd.read('game.arena'),1);
    await rd.cmd('keyart at,0,10,0,-20,1,-22 0');
    const path=resolve(dir,gpu+'.png');
    await rd.shot(path,6);
    const image=readImage(path);
    const cliff=patch(image,210,160,430,240);
    const town=patch(image,805,210,1280,325);
    console.log(gpu,{cliff,town});
    assert.ok(cliff.variation>.85 && cliff.variation<3,'ridge relief');
    assert.ok(cliff.mean>35 && town.mean>cliff.mean+22 && town.mean<104,'valley lighting');
    for (const key of ['cw.three.undrawn','cw.three.missing','level.coplanar_left'])
      assert.equal(await rd.read(key),0,key);
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
