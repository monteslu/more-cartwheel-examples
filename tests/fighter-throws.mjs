// Run under with-gpu-suite.mjs. Joint pairs are the drawn stage x/y in metres.
import { romdev } from './lib/romdev.mjs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const rd = romdev({ session: 'throws-' + process.pid });
function action(seat, motion) {
  const rows = [];
  return (f) => {
    const n = rows.length,
      j = Math.floor(n / 2),
      d = motion[j];
    rows.push([...f['fighter.move'], ...f['sim.fstate'], ...f['fighter.pair'], ...f['fighter.grip']]);
    if (n === (motion.length === 6 ? 58 : 54)) return { stop: true, result: rows };
    const pad = {
      left: '14'.includes(d),
      right: '36'.includes(d),
      down: '123'.includes(d),
      west: j === motion.length - 1,
      south: motion === '5' && n < 2,
    };
    return { ports: seat ? [{}, pad] : [pad, {}], hold: 1 };
  };
}
function check(result, seat, slot) {
  const held = result.filter((r) => r[3 - seat] === 13); // S_THROWN
  assert.equal(held.length, 14);
  // fighter.grip reports seat zero. At the top of the lift both
  // index pads should hook around the other character.
  if (!seat) for (const h of [0,1]) {
    const grip = held[8].slice(36);
    const joint = n => grip.slice(n,n+3);
    const base = joint(13*h+1), tip = joint(13*h+4), hinge = joint(26+3*h);
    const axis = (a,b) => a.map((x,i)=>x-b[i]);
    const u = axis(hinge,base), v = axis(tip,hinge);
    const cos = u.reduce((sum,x,i)=>sum+x*v[i],0)/(Math.hypot(...u)*Math.hypot(...v));
    assert.ok(cos>.53 && cos<.80,'missing or excessive fingertip bend during lift '+cos);
  }
  const actor = held.map((r) => r.slice(4 + 16 * seat));
  const carried = held.map((r) => r.slice(20 - 16 * seat));
  for (let t = 0; t < held.length; t++) {
    if (!seat) assert.equal(held[t][0], slot);
    const a = actor[t],
      b = carried[t];
    assert.ok(Math.abs(a[0] - b[0]) > 0.19, 'heads overlapped');
    for (const foot of [12, 14]) {
      assert.ok(a[foot + 1] > 0.06 && a[foot + 1] < 0.09, 'lost support');
      if (t > 1) assert.ok(Math.abs(a[foot] - actor[1][foot]) < 0.005, 'foot slid after separation');
    }
    // After the lift, the hands open and follow through for three ticks.
    if (t <= 10) for (const hand of [2, 4]) assert.ok(Math.hypot(a[hand] - b[6], a[hand + 1] - b[7]) < 0.15, 'lost grip at ' + t);
  }
  assert.ok(actor[10][9] - actor[3][9] > 0.11, 'attacker did not rise');
  const height = carried[13][9] - carried[3][9];
  assert.ok(height > (slot === 14 ? 0.45 : 0.29), 'missing lift');
  assert.ok(Math.min(carried[13][13], carried[13][15]) > 0.45, 'feet dragged');
  assert.equal(result[result.indexOf(held.at(-1)) + 1][3 - seat], 10); // S_AIRHIT
  return height;
}
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl', 'webgpu']) {
    for (const [train, list] of [
      [
        false,
        [
          [0, 1, 0],
          [2, 1, 1],
          [4, 3, 0],
          [1, 2, 1],
        ],
      ],
      [
        true,
        [
          [1, 3, 0, '41236'],
          [1, 0, 0, '236236'],
        ],
      ],
    ]) {
      await rd.load(resolve('build/cart-wgpu/carts/fighter_test.wasc'), gpu, {
        firstCommand: 'env FIGHTER_NOHUD=1' + (train ? ' FIGHTER_TRAINING=1' : ''),
        deterministicSeed: 1,
        deterministicStepMs: 1000 / 60,
      });
      await rd.step(60);
      for (const [a, b, i, motion = '5'] of list) {
        await rd.cmd('match 0 ' + a + ' ' + b);
        await rd.step(175);
        await rd.seq([
          [{ right: true }, 48, { left: true }],
          [{ right: true }, 30],
          [{}, 6],
        ]);
        const { result } = await rd.policy(
          action,
          { fields: ['sim.fstate', 'fighter.move', 'fighter.pair', 'fighter.grip'], every: 1, maxFrames: 60 },
          i,
          motion,
        );
        const height = check(result, i, motion === '5' ? 10 : motion === '41236' ? 11 : 14);
        for (const key of ['cw.three.missing', 'cw.three.undrawn']) assert.equal(+(await rd.read(key)), 0);
        console.log(gpu, a, b, i, motion, 'lift mm', Math.round(height * 1000), 'hash', await rd.read('sim.hash'));
      }
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
