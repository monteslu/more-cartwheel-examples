// Street Toughs on the cart through romdev, GL and WebGPU, by the pad: a second pad that joined and is never played does
// not keep player 1 on the character select, and nothing is sized for it. From the title player 1 joins (and, in the idle
// run, a second pad joins and never touches its pad again), plays, and on the character select presses attack to be
// ready, as its card says. Alone, the stage starts at once. With the idle seat, the select counts down ("P2 not ready:
// starting in N") and the stage starts without it: the seat is out (no fighter, the waves sized for one), and player 1
// walks on and lands blows.
// Control: sw pick_wait 1 (the select waits for every seat for ever) must leave player 1 on the select for the same frames.
// Ranges, not loops: the power-on presses are one input schedule, and the wait on the select (a look every 30 frames)
// and the walk into the first wave (a look every 12) are one input({op:'policy'}) run, as the loops it replaces looked.
//   node tests/brawler-idle-seat.mjs [--gl] [--webgpu] [--cart <path>]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.BRAWLER_SESSION || 'brawler-idle-seat', OUT = join(ROOT, 'out/brawler-idle-seat');

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/brawler.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: 'brawler-idle-seat' });
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const WAIT = 60 * 20; /* player 1 waits this long after being ready (the idle seat's countdown is 6 s) */

/* player 1 on the select, then on the street: sent to romdev as source (self-contained). Every 30 frames while the
   select is up (and WAIT not spent) read pick.left (the countdown); its picture is taken one frame after the look that
   sees it under 4 s, as a step-and-shot took it. On the street: walk right for 3 s and swing every other 12 frames until
   a blow lands (20 s at most). */
function waiter(WAIT) {
  let frames = 0, left = 0, shot = 0, first = true, street = false, px0 = 0, f = 0, hits = 0, r = null;
  const pad = () => [{ right: f < 60 * 3, west: (f / 12) % 2 === 1 }, {}];
  return (x) => {
    if (!street) {
      let snap = false;
      if (shot === 1) { shot = 2; snap = true; } /* the frame after the look that saw the countdown: its picture */
      else if (!first) {
        const l2 = x['pick.left'];
        if (l2 > left) left = l2;
        if (l2 > 0 && l2 < 60 * 4 && !shot) { shot = 1; return { hold: 1 }; }
      }
      first = false;
      if (frames < WAIT && x['pick.on'] === 1) { frames += 30; return { hold: 30, shot: snap }; }
      r = { pick: x['pick.on'], absent: x['seat.absent'], crew: x['game.crew'], frames, left };
      if (r.pick !== 0) return { stop: true, shot: snap, result: { ...r, hits, moved: 0 } };
      street = true; px0 = x['game.px'][0];
      const ports = pad();
      f += 12;
      return { ports, hold: 12, shot: snap };
    }
    hits = x['game.hits'];
    if (f < 60 * 20 && hits === 0) { const ports = pad(); f += 12; return { ports, hold: 12 }; }
    return { stop: true, result: { ...r, hits, moved: x['game.px'][0] - px0 } };
  };
}

async function run(backend, tag, idle, pre) {
  await rd.load(CART, backend);
  const intro = [[{ south: true }, 4], [{}, 8 + 20], /* the title: Play */ [{ south: true }, 4], [{}, 8] /* the join screen: P1 takes a seat */];
  if (idle) intro.push([{}, 4, { south: true }], [{}, 8]); /* a second pad takes one, and is never touched again */
  intro.push([{ start: true }, 4], [{}, 8 + 30]); /* play: the character select */
  if (pre) { await rd.step(60); await rd.cmd(pre); } else intro.unshift([{}, 60]);
  const s = await rd.seq(intro, { fields: ['shell.players', 'pick.on'] });
  const seats = s.fields['shell.players'], opened = s.fields['pick.on'];
  await rd.seq([[{ west: true }, 4], [{}, 8]]); /* attack: ready (the card's prompt) */
  const p = await rd.policy(waiter, {
    fields: ['pick.on', 'pick.left', 'seat.absent', 'game.crew', 'game.px', 'game.hits'], every: 30, maxFrames: WAIT + 60 * 20 + 120,
    shots: { dir: OUT, prefix: `${backend}-${tag}-countdown` },
  }, WAIT);
  if (p.shots?.length) renameSync(p.shots[0].path, join(OUT, `${backend}-${tag}-countdown.png`));
  await rd.shot(join(OUT, `${backend}-${tag}.png`));
  const r = p.result;
  return { seats, opened, pick: r.pick, frames: r.frames, absent: [...r.absent], crew: r.crew, hits: r.hits, moved: r.moved, left: r.left };
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const one = await run(backend, 'alone', false);
  check('one seat: ready, the stage starts at once', one.seats === 1 && one.opened === 1 && one.pick === 0 && one.frames <= 60 && one.hits > 0, `${one.seats} seat(s), select up ${one.opened}, left after ${one.frames} frames, P1 moved ${one.moved.toFixed(2)} m and landed ${one.hits}`);
  const two = await run(backend, 'idle-seat', true);
  check('a second seat nobody plays: the stage still starts', two.seats === 2 && two.pick === 0 && two.frames < WAIT, `${two.seats} seats, select up ${two.pick} after ${two.frames} frames`);
  check('the countdown shows on the select', two.left > 60 * 3, `pick.left reached ${two.left} ticks`);
  check('the idle seat is out and nothing is sized for it', two.absent[0] === 0 && two.absent[1] === 1 && two.crew === 1, `seat.absent ${two.absent}, game.crew ${two.crew}`);
  check('player 1 plays on', two.hits > 0 && two.moved > 0.5, `moved ${two.moved.toFixed(2)} m, landed ${two.hits}`);
  const ctl = await run(backend, 'control', true, 'sw pick_wait 1');
  check('control: sw pick_wait 1, the select waits for the idle seat', ctl.seats === 2 && ctl.pick === 1 && ctl.frames >= WAIT, `${ctl.seats} seats, select up ${ctl.pick} after ${ctl.frames} frames`);
}
await rd.set({}, {});
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
