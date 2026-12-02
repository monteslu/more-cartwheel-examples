// tuxracer's trick mode (the Practice card's Tricks row), on the cart through romdev, GL and WebGPU:
//   spin     holding the stick to one side through a jump spins Tux (the drawn yaw passes half a turn in the air)
//   clean    a landing within 50 degrees of whole turns pays (one spin 150, one flip 300), one per landing
//   bad      a landing part way round pays nothing and counts as a bad landing
//   score    the run's score is the original's formula plus the trick points
//   frames   a spin and a flip are saved mid-air to look at
// Controls, which must fail: trick mode off, the same jumps pay nothing and the score is the original's formula alone;
// in the Cup the row has no effect.
// Each jump is one or three requests (input schedules with the trick field read at their end), the run to the line one
// input({op:'policy'}) request.
//   node tests/tuxracer-tricks.mjs [--gl] [--webgpu] [--cart <path>]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/tuxracer-tricks');
const SESSION = process.env.TUXRACER_SESSION || 'tuxracer-tricks', AGENT = process.env.TUXRACER_AGENT || 'tuxracer-tricks';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/tuxracer.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: AGENT });
const { tool, bye, cmd, step } = rd;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => bye(130));
/* ranges, not loops: the pad held for a stretch of frames and those frames stepped, in one request, the trick field read
 * at its end */
const hold = async (steps) => (await rd.seq(steps, { fields: ['trick'] })).fields.trick.map(Number);
const ST_RACING = 6, ST_RACE_OVER = 8, PAR = 40;
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };

/** a charged jump (X held a third of a second, let go), holding `air` through the flight; the most yaw and pitch drawn,
 *  and the trick field once he has landed and slid 30 frames hands off */
async function jump(air, shot) {
  let t;
  /* the flight in two ranges (the frame for the sheet in between); the cart keeps the flight's most yaw and pitch */
  if (shot) {
    await rd.seq([[{ west: true }, 20], [air, 18]]);
    await tool('frame', { op: 'stepAndShot', frames: 1, path: shot });
    t = await hold([[air, 71]]);
  } else t = await hold([[{ west: true }, 20], [air, 90]]);
  const after = await hold([[{}, 30]]);
  return { yaw: Math.abs(t[6]), pitch: Math.abs(t[7]), after };
}

/* to the line, paddling, a look every second while the race runs (sent to romdev as source: self-contained) */
function toTheLine(P) {
  return (k) => (+k['game.state'] !== P.ST_RACING ? { stop: true } : { ports: [{ south: true }] });
}

async function run(backend, tricks) {
  await rd.load(CART, backend);
  await step(120);
  await cmd(`opt tricks ${tricks ? 'on' : 'off'}`);
  await cmd('race bunny_hill');
  if (+(await rd.read('game.state')) !== ST_RACING) await step(1800, { stopWhen: { field: 'game.state', equals: ST_RACING, every: 30 } });
  await step(60);
  const tag = `${backend}-${tricks ? 'on' : 'off'}`;
  const r = {};
  r.spin = await jump({ right: true }, join(OUT, `${tag}-spin.png`));
  r.after_spin = r.spin.after;
  await cmd('trick set 360 0'); r.clean_spin = await jump({}); r.t1 = r.clean_spin.after;
  await cmd('trick set 0 360'); r.flip = await jump({}, join(OUT, `${tag}-flip.png`)); r.t2 = r.flip.after;
  await cmd('trick set 200 0'); r.t3 = (await jump({})).after;
  /* on to the line (placed 3 m before it: holding paddle alone runs him into a tree short of it), then the score */
  await cmd('tp finish 3');
  const p = await rd.policy(toTheLine, { fields: ['game.state', 'race.score', 'race.time', 'race.herring', 'trick'], every: 60, maxFrames: 60 * 20 }, { ST_RACING });
  const k = p.fields;
  r.state = +k['game.state'];
  r.score = +k['race.score'], r.time = +k['race.time'], r.herring = +k['race.herring'];
  r.final = k.trick.map(Number);
  await tool('frame', { op: 'stepAndShot', frames: 41, path: join(OUT, `${tag}-results.png`) });
  await tool('host', { op: 'shutdown' });
  return r;
}
const formula = (r) => Math.max(0, Math.trunc(100 * (PAR - r.time) + 200 * r.herring));

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const on = await run(backend, true);
  check('spin: the stick held through a jump spins him', on.spin.yaw >= 180, `${on.spin.yaw} degrees drawn in the air`);
  check('clean: a whole spin lands for 150, a whole flip for 300', on.t1[3] === 150 && on.t2[3] === 300, `last landings ${on.t1[3]}, ${on.t2[3]}; clean ${on.t2[1]}`);
  check('bad: a landing part way round pays nothing', on.t3[2] >= 1 && on.t3[0] === on.t2[0], `bad landings ${on.t3[2]}, points ${on.t2[0]} then ${on.t3[0]}`);
  check('score: the original formula plus the trick points', on.state === ST_RACE_OVER && Math.abs(on.score - (formula(on) + on.final[0])) <= 100,
    `score ${on.score}, formula ${formula(on)} + tricks ${on.final[0]} (state ${on.state})`);
  const off = await run(backend, false);
  check('control: trick mode off, the same jumps pay nothing', off.final[0] === 0 && off.spin.yaw === 0, `points ${off.final[0]}, yaw drawn ${off.spin.yaw}`);
  check('control: trick mode off, the score is the original formula', off.state === ST_RACE_OVER && Math.abs(off.score - formula(off)) <= 100, `score ${off.score}, formula ${formula(off)}`);
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await bye(fail ? 1 : 0);
