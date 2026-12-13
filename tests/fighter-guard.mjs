// Run under with-gpu-suite.mjs. Sample both mirrored skeletons in stage metres.
import assert from 'node:assert/strict';
import { romdev } from './lib/romdev.mjs';
import { resolve } from 'node:path';
const rd = romdev({ session: 'brace-' + process.pid });
function play() {
  const rows = [];
  return (f) => {
    const t = rows.length;
    rows.push([...f['sim.fstate'], ...f['fighter.pair']]);
    if (t === 92) return { stop: true, result: rows };
    const pad = { east: t >= 6 && t < 48, down: t >= 27 && t < 70 };
    return { ports: [pad, pad], hold: 1 };
  };
}
function impact() {
  const rows = [];
  return (f) => {
    const t = rows.length;
    rows.push([...f['sim.fstate'], ...f['sim.pos'], ...f['sim.stats'], ...f['fighter.pair'].slice(16)]);
    if (t === 55) return { stop: true, result: rows };
    return { ports: [{ west: t === 14 }, { east: true }], hold: 1 };
  };
}
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl', 'webgpu']) {
    await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'), gpu, {
      firstCommand: 'env FIGHTER_NOHUD=1',
      deterministicSeed: 1,
      deterministicStepMs: 1000 / 60,
    });
    await rd.step(60);
    for (let i = 0; i < 5; i++) {
      await rd.cmd('match 0 ' + i + ' ' + i);
      await rd.step(175);
      const { result } = await rd.policy(play, { fields: ['sim.fstate', 'fighter.pair'], every: 1, maxFrames: 95 });
      for (let seat = 0; seat < 2; seat++) {
        const a = result.map((r) => r.slice(2 + seat * 16, 18 + seat * 16));
        const drift = Math.max(...a.flatMap((r) => [12, 14].map((k) => Math.abs(r[k] - a[5][k]))));
        const tag = gpu + ' fighter ' + i + ' seat ' + seat;
        assert.deepEqual(
          [5, 25, 46, 68, 91].map((t) => result[t][seat]),
          [1, 8, 8, 4, 1],
          tag,
        );
        assert.ok(drift < 0.003, tag + ' planted foot moved ' + drift);
        for (const row of a)
          for (const j of [13, 15]) assert.ok(row[j] > 0.06 && row[j] < 0.09, tag + ' lost floor contact');
        const lead = seat ? 5 : 3,
          rear = seat ? 3 : 5;
        const high = a[25],
          low = a[46];
        assert.ok(low[9] < high[9] - 0.22, tag + ' missing hip drop');
        assert.ok(Math.abs(high[lead] - high[1]) < 0.08, tag + ' open high guard');
        assert.ok(low[lead] < low[1] - 0.18 && Math.abs(low[rear] - low[1]) < 0.09, tag + ' missing split guard');
        console.log(tag, 'peak ankle drift mm', (1000 * drift).toFixed(3));
      }
    }
    // Bolt strikes Mara after her parry window. Check recoil during the
    // freeze, then check recovery relative to the simulated pushback.
    await rd.cmd('match 0 0 3');
    await rd.step(175);
    await rd.seq([
      [{ right: true }, 48, { left: true }],
      [{ right: true }, 30],
      [{}, 6],
    ]);
    const { result: rows } = await rd.policy(impact, {
      fields: ['sim.fstate', 'sim.pos', 'sim.stats', 'fighter.pair'],
      every: 1,
      maxFrames: 57,
    });
    const hit = rows.findIndex((r) => r[7] === 1);
    assert.ok(hit > 0 && rows[hit][1] === 8, 'expected a blocked punch');
    const before = rows[hit - 1],
      brace = rows[hit + 4],
      recover = rows[hit + 22];
    assert.equal(before[4], brace[4], 'expected hitstop');
    assert.ok(brace[12] > before[12] + 0.055 && brace[21] < before[21] - 0.024, 'missing recoil');
    assert.ok(Math.abs(recover[12] - before[12] - (recover[4] - before[4]) / 1000) < 0.025, 'guard failed to recover');
    for (const key of ['cw.three.missing', 'cw.three.undrawn']) assert.equal(+(await rd.read(key)), 0);
    console.log(gpu, 'blocked punch at', hit, 'hash', await rd.read('sim.hash'));
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
