// Run from the repo root under with-gpu-suite.mjs. Sample the same bones used
// for the sole shadows while crossing the street and pressing into the curb.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const cart = resolve(process.env.BRAWLER_LANE_CART || 'build/cart-wgpu/carts/brawler.wasc');
const rd = romdev({ session: 'brawler-lanes-' + process.pid });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => rd.bye(130));

function course() {
  const rows = [];
  return fields => {
    const n = rows.length;
    rows.push([...fields['nc.look'].slice(2,4), ...fields['game.soles']]);
    if (n === 208) return { stop: true, result: rows };
    const [lx,ly] = n < 102 ? [0,1] : n < 128 ? [1,-1] : n < 166 ? [0,-1] : n < 192 ? [1,0] : [0,0];
    return { ports: [{ axes: { lx,ly } }], hold: 1 };
  };
}

// Only count a heel or toe within 4 mm of the street on both ticks.
// Count the blend separately from the steady stride on either side.
function slip(rows, start, end, minimum) {
  const mm = [];
  for (let i = start; i <= end; i++) {
    const a = rows[i-1], b = rows[i];
    for (const j of [2,5,8,11]) {
      if (Math.max(Math.abs(a[j+1]), Math.abs(b[j+1])) < .004)
        mm.push(1000 * Math.hypot(a[j]-b[j], a[j+2]-b[j+2]));
    }
  }
  assert.ok(mm.length >= minimum, 'Too few contacts from tick ' + start + ' through ' + end);
  const peak = Math.max(...mm);
  assert.ok(peak < 5, 'Sole drift from tick ' + start + ' through ' + end + ' reached ' + peak + ' mm');
  return peak.toFixed(2);
}

async function run(gpu, index, hero) {
  await rd.load(cart, gpu, { deterministicSeed: 1, deterministicStepMs: 1000/60 });
  const select = Array(index).fill([[{axes:{lx:1}},3],[{},34]]).flat();
  await rd.seq([[{},18],[{start:true},2],[{},18],[{start:true},2],[{},50],...select,[{west:true},2],[{},160]]);
  assert.equal((await rd.read('pick.heroes'))[0], hero);
  const { result: rows } = await rd.policy(course, { fields: ['nc.look','game.soles'], every: 1, maxFrames: 215 });
  assert.equal(rows.length, 209);
  assert.ok(rows[0][1] < -1 && Math.abs(rows[101][1]-1.9) < .001 && rows[165][1] < -.5);
  assert.ok(rows[127][0]-rows[102][0] > 1 && rows[191][0]-rows[166][0] > 1);
  // Test the transition itself. Requiring contact during each change
  // prevents a floating rig from scoring a perfect slip measurement.
  const floor = Math.min(...rows.flatMap(r => [r[3], r[6], r[9], r[12]]));
  assert.ok(floor > -.004, 'Sole below the street by ' + -1000 * floor + ' mm');
  console.log(gpu, hero, 'lowest mm', (floor*1000).toFixed(2), 'peak mm per tick', {
    start: slip(rows,1,11,2), brake: slip(rows,56,91,8),
    offCurb: slip(rows,103,114,2), toSide: slip(rows,129,141,1),
    toRun: slip(rows,167,179,1), stop: slip(rows,193,208,4),
    across: slip(rows,12,55,30), curb: slip(rows,92,101,40),
    diagonal: slip(rows,115,127,6), back: slip(rows,142,165,16), forward: slip(rows,180,191,6)
  });
  for (const key of ['cw.three.missing','cw.three.undrawn']) assert.equal(+await rd.read(key), 0);
}

try {
  for (const gpu of ['gl','webgpu'])
    for (const [index,hero] of [0,1,2,17].entries()) await run(gpu, index, hero);
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
