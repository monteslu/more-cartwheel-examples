// Run under with-gpu-suite.mjs after building fighter_test. Both the pad
// script and the measurements use the rendered cart at 60 ticks per second.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const cart = resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc');
const rd = romdev({ session: 'fighter-feet-' + process.pid });
for (const s of ['SIGTERM','SIGINT']) process.on(s, () => rd.bye(130));

function route() {
  const rows = [];
  return fields => {
    const n = rows.length;
    rows.push([fields['sim.pos'][0], fields['sim.pos'][2], fields['sim.fstate'][0], ...fields['fighter.feet']]);
    if (n === 528) return { stop: true, result: rows };
    // Back up, retreat through the last 35 cm, hold back at the wall
    // and repeat. Walk the dummy into the other corner and dash at it.
    const back = n < 84 || n === 96 || n === 100 || (n >= 128 && n < 146) || n === 152 || n === 156;
    const forward = (n >= 182 && n < 483) || n === 493 || n === 497;
    return { ports: [{ axes: { lx: back ? -1 : forward ? 1 : 0 } }], hold: 1 };
  };
}

function check(rows) {
  assert.equal(rows.length, 529);
  assert.deepEqual(rows[101].slice(0,3), [-4050,1500,15]);
  assert.deepEqual(rows[107].slice(0,3), [-4400,1500,15]);
  assert.deepEqual(rows[157].slice(0,3), [-4400,1500,15]);
  assert.deepEqual(rows[498].slice(0,3), [3838,4400,14]);
  assert.equal(rows[528][2], 1);
  // Bolt's ankle is 74 mm up with the sole flat. Count both feet on
  // consecutive grounded frames, including the transitions into guard.
  let peak = 0, contacts = 0;
  for (let tick = 1; tick < rows.length; tick++) {
    const a = rows[tick-1], b = rows[tick];
    for (const j of [3,5]) {
      assert.ok(b[j+1] > .072, 'ankle below floor at tick ' + tick);
      if (tick >= 157 && tick <= 178 || tick >= 498 && tick <= 515)
        assert.ok(b[j+1] < .078, 'stepping in place at tick ' + tick);
      if (Math.max(a[j+1], b[j+1]) > .078) continue;
      const slip = Math.abs(a[j] - b[j])*1000;
      assert.ok(slip < 3, 'planted ankle slid ' + slip.toFixed(2) + ' mm at tick ' + tick);
      peak = Math.max(peak, slip);
      contacts++;
    }
  }
  assert.ok(contacts > 500);
  assert.ok(rows.slice(103,115).some(r => Math.min(r[4],r[6]) > .10), 'missing dash lift');
  return { contacts, peakMM: peak.toFixed(3) };
}

try {
  for (const gpu of ['gl','webgpu']) {
    await rd.load(cart, gpu, { firstCommand: 'env FIGHTER_TRAINING=1 FIGHTER_NOHUD=1',
      deterministicSeed: 1, deterministicStepMs: 1000/60 });
    await rd.step(60);
    await rd.cmd('match 0 0 0');
    await rd.step(177);
    assert.deepEqual(await rd.read('sim.def'), [0,0]);
    const { result } = await rd.policy(route, { fields: ['sim.pos','sim.fstate','fighter.feet'], every: 1, maxFrames: 535 });
    console.log(gpu, check(result));
    for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(+await rd.read(key), 0);
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
