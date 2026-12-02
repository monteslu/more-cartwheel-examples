// coopplatformer on the cart through romdev, GL and WebGPU, by the pad: from the title, player 1 runs the first level
// the way its hints say (hold Run, jump what is in the way), alone and with a second seat that joined and was never
// played. A seat nobody plays holds nobody back: the camera follows the player, the idle one is carried along in a
// bubble, and player 1 gets as far as alone (past column GOAL). Control: sw idle_anchor 1 (the idle seat holds the
// group back, as the game once let it: the player is bubbled back to the start whenever they get a screen and a half
// ahead) must keep player 1 short of GOAL in the same frames.
// The run plays inside romdev as one input({op:'policy'}) call (the runner below looks between its moves, as before),
// so a run is about ten requests.
//   node tests/coopplatformer-idle-seat.mjs [--gl] [--webgpu] [--cart <path>] [--legs alone,idle,control]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.COOP_SESSION || 'coopplatformer-idle-seat', OUT = join(ROOT, 'out/coopplatformer-idle-seat');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/coopplatformer.wasc')));
const LEGS = arg('--legs', 'alone,idle,control').split(',');
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
/* the first level (COOP_MAP=0): flat to the spike pit at columns 80 to 86, the first flag at 92, steps up at 105 and 111.
 * Player 1 takes a running jump at the pit's lip, as its sign and the hint line say, and jumps a step it runs into. The
 * control is bubbled back to the idle seat at the start once a screen and a half ahead, short of the first flag. */
const GOAL = 108, FRAMES = 60 * 50, LIPS = [78.6];
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
const rd = romdev({ session: SESSION, agent: 'coopplatformer-idle-seat' });
const dbg = async () => { const v = await rd.tool('wasm', { op: 'debugState' }), o = {}; for (const f of v.fields) o[f.name] = f.values ?? f.value; return o; };
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };

/* the runner, sent to romdev as source (self-contained): player 1 runs right holding Run; when a stretch of running
 * gains nothing, a running jump held for height; at a lip, a running jump held for height; in small steps coming up
 * to a lip. It looks at player 1's column before each move (a move's parts play without a look between, as before)
 * and ends past GOAL (a fall sends player 1 back to the last flag: how far they got is what counts) or after FRAMES. */
function runner(GOAL, FRAMES, LIPS) {
  let frames = 0, best = -1e9, stall = 0, maxx = -1e9;
  const queue = [], R = { right: true, west: true }, RJ = { right: true, west: true, south: true };
  const move = (parts, n) => { queue.push(...parts.slice(1)); frames += n; return { ports: [parts[0][0], {}], hold: parts[0][1], result: { frames, maxx } }; };
  return (k) => {
    if (queue.length) { const [p, h] = queue.shift(); return { ports: [p, {}], hold: h, result: { frames, maxx } }; }
    if (frames >= FRAMES) return { stop: true, result: { frames, maxx } };
    const x = k['g.ppos'][0];
    maxx = Math.max(maxx, x);
    if (maxx >= GOAL) return { stop: true, result: { frames, maxx } };
    if (x > best + 0.3) best = x, stall = 0; else stall++;
    if (LIPS.some((l) => x > l - 1.2 && x < l + 0.3)) { stall = 0; return move([[RJ, 26], [R, 20]], 46); }
    if (stall >= 2) { stall = 0; return move([[R, 4], [RJ, 22], [R, 6]], 32); }
    const n = LIPS.some((l) => x > l - 8 && x < l) ? 2 : 15;
    return move([[R, n]], n);
  };
}

// from the title: Play, the seats join (P1, and P2 when idle), Start; P2 never touches its pad again
async function run(backend, tag, idle, pre) {
  await rd.load(CART, backend);
  await rd.step(60);
  if (pre) await rd.cmd(pre);
  /* each press held 3 frames, let go 8: one input schedule */
  const s = await rd.seq([[{ south: true }, 3], [{}, 8], [{}, 20], [{ south: true }, 3], [{}, 8], ...(idle ? [[{}, 3, { south: true }], [{}, 8]] : []), [{ start: true }, 3], [{}, 8]], { fields: ['g.state'] });
  if (+s.fields['g.state'] !== 3) await rd.step(600, { stopWhen: { field: 'g.state', equals: 3, every: 30 } }); /* the level is up */
  const players = +(await rd.step(60, { fields: ['g.players'] })).fields['g.players'];
  const p = await rd.policy(runner, { fields: ['g.ppos'], every: 15, maxFrames: FRAMES + 46 }, GOAL, FRAMES, LIPS);
  const { frames, maxx } = p.result;
  await rd.shot(join(OUT, `${backend}-${tag}.png`));
  const o = await dbg(), pp = o['g.ppos'];
  return { players, frames, x: pp[0], maxx, p2: pp[2], carried: +o['g.carried'], idle: o['g.idle'], deaths: +o['g.deaths'] };
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (LEGS.includes('alone')) {
    const one = await run(backend, 'alone', false);
    check('one seat: player 1 runs the first level past column ' + GOAL, one.players === 1 && one.maxx >= GOAL, `${one.players} player(s), column ${one.maxx.toFixed(1)} after ${one.frames} frames (${one.deaths} falls)`);
  }
  if (LEGS.includes('idle')) {
    const two = await run(backend, 'idle-seat', true);
    check('a second seat nobody plays: player 1 still gets past column ' + GOAL, two.players === 2 && two.maxx >= GOAL && two.carried > 0, `${two.players} players, column ${two.maxx.toFixed(1)} after ${two.frames} frames (the idle seat carried ${two.carried} times, at column ${two.p2.toFixed(1)}, idle ${two.idle[1]} ticks, ${two.deaths} falls)`);
  }
  if (LEGS.includes('control')) {
    const ctl = await run(backend, 'control', true, 'sw idle_anchor 1');
    check('control: sw idle_anchor 1, the idle seat holds player 1 back', ctl.players === 2 && ctl.maxx < GOAL, `${ctl.players} players, furthest column ${ctl.maxx.toFixed(1)} after ${ctl.frames} frames (now at ${ctl.x.toFixed(1)}, the idle seat at ${ctl.p2.toFixed(1)}, ${ctl.deaths} falls)`);
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
