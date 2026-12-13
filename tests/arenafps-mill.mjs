// Sample a unit vector transformed by the live sail node on both backends.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { romdev } from './lib/romdev.mjs';

const cart = fileURLToPath(new URL('../build/cart-wgpu/carts/arenafps_auto.wasc', import.meta.url));
const rd = romdev({session:'arena-mill-'+process.pid});
async function enter(id) {
  assert.equal((await rd.cmd(`match ${id} 0 1 1`)).ok,true);
  await rd.step(10);
  assert.equal(await rd.read('game.arena'),id);
}
async function sample() {
  const tick = await rd.read('game.ticks');
  const up = await rd.read('level.sail_y');
  assert.ok(Math.abs(up-Math.cos(tick*2*Math.PI/600))<.012,`sail at tick ${tick} reads ${up}`);
  for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(key),0,key);
  return up;
}
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(cart,gpu,{wgpu:gpu==='webgpu',preferredSize:{width:640,height:360},
      deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    await enter(3);
    const start = await sample();
    for (const tick of [75,150,300,450,600]) {
      await rd.step(tick-await rd.read('game.ticks'));
      await sample();
    }
    await enter(1);
    assert.equal(await rd.read('level.sail_y'),0);
    await enter(3);
    assert.equal(await sample(),start);
    console.log(gpu,'windmill passed');
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
