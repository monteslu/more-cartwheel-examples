// Run under with-gpu-suite.mjs. Follow the yellow trolley and lower
// pulley separately, using the stationary bridge as a camera reference.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readImage } from '../deps/cartwheel-engine/tools/lib/png.mjs';
import { romdev } from './lib/romdev.mjs';

function center({w,h,rgba}, low, high) {
  let sum = 0, count = 0;
  for (let y=Math.round(low*h); y<high*h; y++) for (let x=0; x<w; x++) {
    const i=4*(y*w+x), r=rgba[i], g=rgba[i+1], b=rgba[i+2];
    if (r>110 && g>78 && r>1.14*g && g>1.65*b && r<2.1*g) {
      sum+=x;
      count++;
    }
  }
  assert.ok(count>w*.15,'missing crane paint at height '+low);
  return sum/count/w;
}

function crossing(images) {
  let prev=0;
  for (const [i,image] of images.entries()) {
    const bridge=center(image,.28,.34), trolley=center(image,.383,.421), pulley=center(image,.518,.547);
    console.log(i,{bridge,trolley,pulley});
    assert.ok(Math.abs(bridge-.5)<.04,'bridge moved');
    assert.ok(Math.abs(trolley-pulley)<.04,'pulley left the trolley');
    assert.ok(trolley>prev+.035,'trolley stopped or reversed early');
    if (!i) assert.ok(trolley<.27,'missed left stop');
    prev=trolley;
  }
  assert.ok(prev>.73,'missed right stop');
}

const rd=romdev({session:'arena-hoist-'+process.pid});
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const dir=resolve('out/arena-hoist',gpu);
    mkdirSync(dir,{recursive:true});
    const loaded=await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'),gpu,{
      preferredSize:{width:1600,height:900}, deterministicSeed:1, deterministicStepMs:1000/60
    });
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    assert.ok((await rd.cmd('match 0 0 0 1')).ok);
    await rd.step(10);
    await rd.cmd('keyart at,0,6.75,-1,0,6.75,-7 0');
    const shots=[15,165,285,430,585].map(frame=>({frame,shot:resolve(dir,frame+'.png')}));
    await rd.step(585,{looks:shots});
    crossing(shots.map(({shot})=>readImage(shot)));
    for (const key of ['level.coplanar_left','cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(key),0,key);
  }
} catch(error) {
  console.error(error);
  await rd.bye(1);
}
await rd.bye(0);
