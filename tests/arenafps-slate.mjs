// Run under with-gpu-suite.mjs at the default quality. From the south
// walkway, look across the wet deck toward two lamps. Keep the near
// stone legible and the reflected highlights local to the puddles.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {readImage} from '../deps/cartwheel-engine/tools/lib/png.mjs';
import {romdev} from './lib/romdev.mjs';

function floorStats({w,h,rgba}, x0,y0,x1,y1) {
  const light = i => (rgba[i]+2*rgba[i+1]+rgba[i+2])/4;
  let n=0, edges=0, bright=0, total=0;
  for (let y=Math.floor(y0*h); y<y1*h; y++) for (let x=Math.floor(x0*w); x<x1*w; x++) {
    const i=4*(y*w+x), l=light(i);
    if (Math.max(Math.abs(l-light(i-4)),Math.abs(l-light(i-4*w)))>15) edges++;
    if (l>150) bright++;
    total+=l;
    n++;
  }
  return {edges:edges/n, bright:bright/n, mean:total/n};
}

const rd=romdev({session:'terrace-slate-'+process.pid});
const dir=resolve('out/arena-slate');
mkdirSync(dir,{recursive:true});
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded=await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'),gpu,{
      preferredSize:{width:1920,height:1080},deterministicSeed:1,deterministicStepMs:1000/60
    });
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    assert.ok((await rd.cmd('match 2 0 0 1')).ok);
    await rd.step(89);
    assert.equal(await rd.read('game.arena'),2);
    await rd.cmd('keyart at,9,5.6,13,15,6,28 0');
    const path=resolve(dir,gpu+'.png');
    await rd.shot(path,6);
    const image=readImage(path);
    const far=floorStats(image,.04,.644,.49,.726);
    const near=floorStats(image,.02,.8,.58,.977);
    console.log(gpu,{far,near});
    assert.ok(near.mean>18 && near.mean<55,'foreground exposure');
    assert.ok(near.edges>.005 && near.edges<.065,'missing texture or harsh grid');
    assert.ok(far.bright>.0006 && far.bright<.02,'missing or excessive lamp highlights');
    for(const key of ['cw.three.undrawn','cw.three.missing','level.coplanar_left'])
      assert.equal(await rd.read(key),0,key);
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
