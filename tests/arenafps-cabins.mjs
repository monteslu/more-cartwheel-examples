// Run under with-gpu-suite.mjs. Sample both scene nodes, including the
// terminal dwell, reversal and a round trip through a different arena.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { romdev } from './lib/romdev.mjs';

const cart = fileURLToPath(new URL('../build/cart-wgpu/carts/arenafps_auto.wasc', import.meta.url));
const rd = romdev({session:'arena-cabins-'+process.pid});
async function position() {
  const [left,right] = await rd.read('level.cabin_x');
  assert.ok(Math.abs(left+right)<.001 && Math.abs(right)<=31.001);
  for (const name of ['cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(name),0,name);
  console.log(await rd.read('game.ticks'),left,right);
  return right;
}
async function enter(id) {
  assert.equal((await rd.cmd(`match ${id} 0 1 1`)).ok,true);
  await rd.step(10);
  assert.equal(await rd.read('game.arena'),id);
  return position();
}
try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(cart,gpu,{wgpu:gpu==='webgpu',preferredSize:{width:640,height:360},
      deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    const start = await enter(4);
    assert.ok(start>9 && start<12);
    for (const [tick,target] of [[120,0],[735,-31],[821,-31],[1440,0],[2080,31]]) {
      const frames = tick-await rd.read('game.ticks');
      await rd.step(frames);
      assert.ok(Math.abs(await position()-target)<.14,`cabin at tick ${tick}`);
    }
    assert.equal(await enter(1),0);
    assert.equal(await enter(4),start);
    console.log(gpu,'cable cars passed');
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
