// Run under with-gpu-suite.mjs. Replay Grit's first knockdown against Mara.
// Keep a bright contact without washing out the fighters during hitstop.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {readImage} from '../deps/cartwheel-engine/tools/lib/png.mjs';
import {romdev} from './lib/romdev.mjs';

function region({w,h,rgba},x0,y0,x1,y1) {
  assert.equal(w,1920);
  assert.equal(h,1080);
  let white=0, sum=0;
  for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
    const i=(y*w+x)*4;
    if (Math.min(rgba[i],rgba[i+1],rgba[i+2])>230) white++;
    sum += rgba[i]+rgba[i+1]+rgba[i+2];
  }
  return {white,mean:sum/(3*(x1-x0)*(y1-y0))};
}

function check(dir) {
  const frame = n=>readImage(resolve(dir,n+'.png'));
  const glove = im=>region(im,965,400,1170,640);
  const before = glove(frame(170));
  for (const n of [172,174,177]) {
    const im=frame(n), contact=glove(im), face=region(im,1150,360,1290,590);
    console.log(dir,n,'near white pixels at contact',contact.white,'around face',face.white);
    assert.ok(face.white<75 && contact.white<900,'blown highlights on impact');
    if (n===174) assert.ok(contact.mean>before.mean+45 && contact.white>20,'missing contact flash');
  }
}

// In the opening trade on the roof, Mara's flying boot meets Grit's
// leg near row 475. The centre of the gameplay box is below both boots.
// Count the warm burst above and below the shin during hitstop.
function checkJump(dir) {
  const {w,h,rgba}=readImage(resolve(dir,'jump.png'));
  assert.equal(w,1920);
  assert.equal(h,1080);
  let contact=0, below=0;
  for (let y=410;y<690;y++) for (let x=845;x<1100;x++) {
    const i=4*(y*w+x);
    if (rgba[i+1]>170 && rgba[i+2]>130) {
      if (y<540) contact++;
      else below++;
    }
  }
  console.log(dir,'jump contact pixels',contact,'below',below);
  assert.ok(contact>3000 && contact>3*below,'jump burst missed the boot');
}

const rd=romdev({session:'fighter-impact-'+process.pid});
try {
  for (const gpu of ['gl','webgpu']) {
    const dir=resolve('out/fighter-impact',gpu);
    mkdirSync(dir,{recursive:true});
    const load=await rd.load(resolve('build/cart-wgpu/carts/fighter_auto.wasc'),gpu,
      {preferredSize:{width:1920,height:1080},deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(load.gpu,gpu);
    await rd.step(40);
    await rd.cmd('match 0 1 3');
    await rd.step(197,{looks:[170,172,174,177].map(frame=>({frame,shot:resolve(dir,frame+'.png')}))});
    for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(key),0);
    check(dir);
    await rd.cmd('match 0 3 1');
    await rd.shot(resolve(dir,'jump.png'),137);
    checkJump(dir);
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
