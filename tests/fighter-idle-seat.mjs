// fighter on the cart through romdev, GL and WebGPU, by the pad: a second pad that joined and is never played does not
// keep player 1 on the select screen. From the title player 1 joins (and, in the idle run, a second pad joins and never
// touches its pad again), player 1 presses lock in and then waits, as the screen says. Alone, the match against the
// computer starts at once. With the idle seat, the screen counts down "P2 has not locked in: the computer plays P2 in N"
// and the match starts with the computer playing P2 (it moves or lands a blow on player 1 within 20 s).
// Control: sw seat_wait 1 (the select screen waits for ever for a seat that never locks in, as it once did) must leave
// player 1 on the select screen for the same frames.
// Ranges, not loops: the power-on presses are one input schedule, and the wait on the select screen and the first 20 s of
// the match are one input({op:'policy'}) run that looks every 30 frames as the loop it replaces did (a run is a handful of
// romdev requests).
//   node tests/fighter-idle-seat.mjs [--gl] [--webgpu] [--cart <path>]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.FIGHTER_SESSION || 'fighter-idle-seat', OUT = join(ROOT, 'out/fighter-idle-seat');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/fighter.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: 'fighter-idle-seat' });
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const WAIT = 60 * 20; /* player 1 waits this long after locking in (the seat's wait is 12 s) */

/* player 1 waits on the select screen, then stands in the match: sent to romdev as source (self-contained). Every 30
   frames: while the select screen is up (and WAIT not spent) read seat.wait (the countdown) and wait on; the countdown's
   picture is taken one frame after the look that sees it past 8 s, as a step-and-shot took it. Once the match is up the
   side across must move or land a blow on player 1 within 20 s. */
function waiter(WAIT) {
  let frames = 0, banner = 0, shot = 0, first = true, match = false, pos0 = 0, hp0 = 0, f = 0, acted = false, r = null;
  return (x) => {
    if (!match) {
      let snap = false;
      if (shot === 1) { shot = 2; snap = true; } /* the frame after the look that saw the countdown: its picture */
      else if (!first) {
        const w = x['seat.wait'];
        if (w > 60 * 6) banner = Math.max(banner, w);
        if (w > 60 * 8 && !shot) { shot = 1; return { hold: 1 }; }
      }
      first = false;
      if (frames < WAIT && x['game.panel'] === 0) { frames += 30; return { hold: 30, shot: snap }; }
      r = { panel: x['game.panel'], cpu: x['seat.cpu'], frames, banner };
      if (r.panel !== 1) return { stop: true, shot: snap, result: { ...r, acted } };
      match = true; pos0 = x['sim.pos'][2]; hp0 = x['sim.hp'][0];
      f += 30;
      return { hold: 30, shot: snap };
    }
    acted = Math.abs(x['sim.pos'][2] - pos0) > 100 || x['sim.hp'][0] < hp0;
    if (f < 60 * 20 && !acted) { f += 30; return { hold: 30 }; }
    return { stop: true, result: { ...r, acted } };
  };
}

async function run(backend, tag, idle, pre) {
  await rd.load(CART, backend);
  const intro = [[{ south: true }, 4], [{}, 8 + 20], /* the title: Play */ [{ south: true }, 4], [{}, 8] /* the join screen: a seat */];
  if (idle) intro.push([{}, 4, { south: true }], [{}, 8]); /* a second pad takes one, and is never touched again */
  intro.push([{ start: true }, 4], [{}, 8 + 30]); /* play */
  if (pre) { await rd.step(60); await rd.cmd(pre); } else intro.unshift([{}, 60]);
  const s = await rd.seq(intro, { fields: ['shell.players'] });
  const seats = s.fields['shell.players'];
  await rd.seq([[{ south: true }, 4], [{}, 8]]); /* the select screen: lock in */
  const p = await rd.policy(waiter, {
    fields: ['game.panel', 'seat.wait', 'seat.cpu', 'sim.pos', 'sim.hp'], every: 30, maxFrames: WAIT + 60 * 20 + 120,
    shots: { dir: OUT, prefix: `${backend}-${tag}-countdown` },
  }, WAIT);
  if (p.shots?.length) renameSync(p.shots[0].path, join(OUT, `${backend}-${tag}-countdown.png`));
  await rd.shot(join(OUT, `${backend}-${tag}.png`));
  const r = p.result;
  return { seats, panel: r.panel, frames: r.frames, cpu: [...r.cpu], acted: r.acted, banner: r.banner };
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const one = await run(backend, 'alone', false);
  check('one seat: lock in, the match against the computer starts', one.seats === 1 && one.panel === 1 && one.frames <= 60 && one.acted, `${one.seats} seat(s), panel ${one.panel} after ${one.frames} frames, the computer acted ${one.acted}`);
  const two = await run(backend, 'idle-seat', true);
  check('a second seat nobody plays: the match still starts', two.seats === 2 && two.panel === 1 && two.frames < WAIT, `${two.seats} seats, panel ${two.panel} after ${two.frames} frames`);
  check('the countdown shows on the select screen', two.banner > 60 * 6, `seat.wait reached ${two.banner} ticks with the countdown up`);
  check('the computer plays the idle seat', two.cpu[0] === 0 && two.cpu[1] === 1 && two.acted, `seat.cpu ${two.cpu}, P2 acted ${two.acted}`);
  const ctl = await run(backend, 'control', true, 'sw seat_wait 1');
  check('control: sw seat_wait 1, the select screen waits for the idle seat', ctl.seats === 2 && ctl.panel === 0 && ctl.frames >= WAIT, `${ctl.seats} seats, panel ${ctl.panel} after ${ctl.frames} frames`);
}
await rd.set({}, {});
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
