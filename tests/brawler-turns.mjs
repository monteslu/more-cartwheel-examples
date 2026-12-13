// Run under with-gpu-suite.mjs. Two reversals in stride, a stop, then a turning punch.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const cart = resolve(process.env.BRAWLER_TURN_CART || 'build/cart-wgpu/carts/brawler.wasc');
const rd = romdev({ session: 'brawler-turns-' + process.pid });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => rd.bye(130));

function course() {
  const rows = [];
  return (f) => {
    const n = rows.length;
    rows.push([f['game.px'][0], ...f['game.soles']]);
    if (n === 105) return { stop: true, result: rows };
    const lx = n < 18 ? 1 : n < 47 ? -1 : n < 72 ? 1 : n < 80 ? 0 : -1;
    return { ports: [{ axes: { lx }, west: n === 80 }], hold: 1 };
  };
}

async function run(gpu, index, hero) {
  await rd.load(cart, gpu, { deterministicSeed: 1, deterministicStepMs: 1000 / 60 });
  const select = Array(index)
    .fill([
      [{ axes: { lx: 1 } }, 3],
      [{}, 34],
    ])
    .flat();
  await rd.seq([
    [{}, 18],
    [{ start: true }, 2],
    [{}, 18],
    [{ start: true }, 2],
    [{}, 50],
    ...select,
    [{ west: true }, 2],
    [{}, 160],
  ]);
  assert.equal((await rd.read('pick.heroes'))[0], hero);
  const { result: rows } = await rd.policy(course, { fields: ['game.px', 'game.soles'], every: 1, maxFrames: 108 });
  assert.equal(rows.length, 106);
  // Read direction from the actual heel-to-toe vectors in world space.
  let peak = 0;
  for (const [start, end, sign] of [
    [18, 26, -1],
    [47, 55, 1],
    [80, 89, -1],
  ]) {
    assert.ok(sign * (rows[start + 1][0] - rows[start][0]) > 0.04, 'delayed direction change');
    for (const foot of [1, 7]) {
      const yaw = (t) => Math.atan2(rows[t][foot + 3] - rows[t][foot], rows[t][foot + 5] - rows[t][foot + 2]);
      assert.ok(sign * yaw(start) < -1 && sign * yaw(end) > 1, 'incomplete turn at ' + start);
      for (let t = start + 1; t <= end; t++) {
        const d = sign * (yaw(t) - yaw(t - 1));
        assert.ok(d > -0.06 && d < 0.63, 'turn discontinuity ' + d + ' at ' + t);
        peak = Math.max(peak, d);
      }
    }
  }
  const floor = Math.min(...rows.slice(73, 81).flatMap((r) => [2, 5, 8, 11].map((i) => r[i])));
  assert.ok(floor > -0.004, 'shoe below street by ' + -floor);
  console.log(
    gpu,
    hero,
    'max turn degrees',
    ((peak * 180) / Math.PI).toFixed(1),
    'stop clearance mm',
    (1000 * floor).toFixed(2),
    'hash',
    await rd.read('game.hash'),
  );
  for (const key of ['cw.three.missing', 'cw.three.undrawn']) assert.equal(+(await rd.read(key)), 0);
}

try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl', 'webgpu'])
    for (const [index, hero] of [0, 1, 2, 17].entries()) await run(gpu, index, hero);
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
