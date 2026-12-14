// Tux stands on the snow and slides on his belly, on the cart through romdev, GL and WebGPU. The game reports how far
// above the snow it draws his left sole, his right sole and his belly (debug tux.ground, mm: the lowest of each part's
// samples against the course height under it, as drawn). The walk-in on Bunny Hill: while he walks the lower sole is on
// the snow (-15 to +8 mm: the walk-in lifts him so a leg swung back never puts its toes into the snow), standing (keys 2.5 to 3.2 s) both soles are (-15 to
// +15 mm); racing, paddling down the first slope, his belly is on the snow (median -40 to 0 mm, never below -80).
// Check that the walk-in looks downhill and that Tux stays parked on the results screen.
// The looks run inside romdev (input({op:'policy'}), one request for the walk-in and one for the slide), about a dozen
// requests a run.
// Control: TUXRACER_TUX_LIFT=0.06 (the model drawn 6 cm up) must fail, or the check could not see a floating Tux.
//   node tests/tuxracer-grounding.mjs [--gl] [--webgpu] [--cart <path>] [--no-control]
import { romdev } from './lib/romdev.mjs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/tuxracer.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const SESSION = process.env.TUXRACER_SESSION || 'tuxracer-grounding', AGENT = process.env.TUXRACER_AGENT || 'tuxracer-grounding';
const rd = romdev({ session: SESSION, agent: AGENT });
const { tool, bye, cmd, step } = rd;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => bye(130));
const ST_INTRO = 5, ST_RACING = 6;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

/* The looks, sent to romdev as source (self-contained; P carries the constants): romdev reads tux.ground every P.every
 * frames and this keeps the samples. walk-in: a look at each frame f from its first measured tick, until the state leaves
 * the walk-in; f <= 100 walking (the lower sole), 125 to 160 standing (both soles). race: the pad held on paddle, the
 * belly read after each held stretch (the look at frame 0 is before any; the last comes back as the run's fields). */
function looks(P) {
  const walk = [], stand = [], belly = [];
  let maxZ = -1;
  return (k, _h, t) => {
    const g = k['tux.ground'].map(Number), f = t.frame;
    if (P.part === 'walk') {
      if (g[3] !== P.ST_INTRO) return { stop: true, result: { walk, stand, maxZ } };
      if (f > 0) maxZ = Math.max(maxZ, Number(k['dbg.cam_r'][5]));
      if (f <= 100) walk.push(Math.min(g[0], g[1]));
      if (f >= 125 && f <= 160) stand.push([g[0], g[1]]);
      return { result: { walk, stand, maxZ } };
    }
    if (f > 0 && g[3] === P.ST_RACING) belly.push(g[2]);
    return { ports: [{ south: true }], result: { belly } };
  };
}

async function run(backend, lift) {
  await rd.load(CART, backend);
  await step(60);
  if (lift) await cmd(`env TUXRACER_TUX_LIFT=${lift}`);
  await cmd('race bunny_hill');
  /* to the walk-in, a look every 10 frames */
  if (+(await rd.read('game.state')) !== ST_INTRO) await step(1200, { stopWhen: { field: 'game.state', equals: ST_INTRO, every: 10 } });
  await step(1); /* the walk-in's first tick measured */
  /* the walk-in: a look every 5 frames from its first frame, 165 frames at most, one request */
  const w = await rd.policy(looks, { fields: ['tux.ground', 'game.state', 'dbg.cam_r'], every: 5, maxFrames: 165 }, { part: 'walk', ST_INTRO, ST_RACING });
  const { walk, stand, maxZ } = w.result;
  if (+w.fields['game.state'] !== ST_RACING) await step(300, { stopWhen: { field: 'game.state', equals: ST_RACING, every: 10 } });
  /* racing: paddling down the first slope, a look every 10 frames, ten seconds, one request */
  const b = await rd.policy(looks, { fields: ['tux.ground'], every: 10, maxFrames: 600 }, { part: 'race', ST_INTRO, ST_RACING });
  const belly = b.result.belly, g = b.fields['tux.ground'].map(Number);
  if (g[3] === ST_RACING) belly.push(g[2]);
  let parked;
  if (!lift) {
    await rd.seq([[{}, 1]]);
    await cmd('tp finish 3');
    const fields = ['game.state', 'dbg.body_r', 'tux.speed', 'phys.airborne', 'race.finish_events'];
    const a = (await step(210, { fields })).fields;
    const end = (await step(120, { fields })).fields;
    const z = end['dbg.body_r'][2];
    parked = end['game.state'] === 8 && end['race.finish_events'] === 1 && end['tux.speed'] === 0 &&
      end['phys.airborne'] === 0 && z <= -470 && z >= -472.5 &&
      end['dbg.body_r'].every((value, i) => value === a['dbg.body_r'][i]);
  }
  await tool('host', { op: 'shutdown' });
  return { walk, stand, belly, maxZ, parked };
}

function judge(r) {
  const out = [];
  const wlo = Math.min(...r.walk), whi = Math.max(...r.walk);
  out.push({ name: 'walking, the lower sole on the snow', ok: r.walk.length >= 15 && wlo >= -15 && whi <= 8, d: `${r.walk.length} looks, ${wlo} to ${whi} mm` });
  const s = r.stand.flat(), slo = Math.min(...s), shi = Math.max(...s);
  out.push({ name: 'standing, both soles on the snow', ok: r.stand.length >= 6 && slo >= -15 && shi <= 15, d: `${r.stand.length} looks, ${slo} to ${shi} mm` });
  const bm = median(r.belly), blo = Math.min(...r.belly);
  out.push({ name: 'sliding, the belly on the snow', ok: r.belly.length >= 40 && bm >= -40 && bm <= 0 && blo >= -80, d: `${r.belly.length} looks, median ${bm} mm, lowest ${blo} mm` });
  return out;
}

let fail = 0;
for (const backend of BACKENDS) {
  const r = await run(backend, 0);
  console.log(backend, 'walk-in camera maximum Z direction', r.maxZ, 'parked after finish', r.parked);
  if (!(r.maxZ < 0) || !r.parked) fail++;
  for (const c of judge(r)) { console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${backend} ${c.name}: ${c.d}`); if (!c.ok) fail++; }
  if (!process.argv.includes('--no-control')) {
    const k = await run(backend, 0.06);
    const bad = judge(k).filter((c) => !c.ok);
    const caught = bad.length === 3;
    console.log(`${caught ? 'ok  ' : 'FAIL'} ${backend} control (drawn 6 cm up) caught by every check: ${judge(k).map((c) => `${c.ok ? 'passed' : 'failed'} ${c.d}`).join('; ')}`);
    if (!caught) fail++;
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await bye(fail ? 1 : 0);
