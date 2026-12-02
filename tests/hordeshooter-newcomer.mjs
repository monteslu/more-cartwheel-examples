// hordeshooter, a newcomer's first floor, on the cart through romdev, GL and WebGPU, by the pad and the screen alone. From
// power-on the title's Play, the join screen's join and Start; then the Yard played from what the picture shows (nc.look,
// set from what is drawn, in screen positions): the enemies and the boss inside the picture, the gems and power-ups lying
// in it, the upgrade cards when they come up, the STEP IN marker once the way down is open. No map, no route, no wave list.
// The player is a person, not a perfect bot: it acts on what the screen showed 0.3 s before (reaction delay), aims with a
// wandering error of up to 12 degrees and a jitter on top (aim error), steers with a jitter, dashes away from a close
// enemy only some of the times it could, reads the cards for a second before picking one at random, and turns away when
// it walks into a wall. A pause and a resume on the way.
//   alone: the boss falls, the way down opens and the player steps in: floor 2 inside 15 minutes.
//   idle seat: a second pad joins and never touches anything again; the floor is still finished, the horde is sized for
//   the one person playing (game.crew 1) and the yard slows while that person's cards are up (game.slow).
// Controls, which must fail: the same person with no STEP IN marker over the open hatch (sw no_marker 1) does not find the
// way down in 90 s; under the old rules for an idle seat (sw idle_crew 1) the horde is sized for it too (game.crew 2),
// the yard never slows for the cards, and the idle soldier, standing where it stood, holds the team box and its
// tether: the person cannot reach the open hatch in 2 minutes (the shipped soft lock this gate found).
// The floor runs inside romdev as one input({op:'policy'}) call: romdev reads nc.look every 9 frames and runs the person
// below in its sandbox (the pause, its picture and the other pictures on the way included), so a run is about a dozen
// requests, not two a decision.
//   node tests/hordeshooter-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--no-control | --control-only] [--no-idle]
import { romdev } from './lib/romdev.mjs';
import { romdevCalls } from './lib/romdev-url.mjs';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/hordeshooter-newcomer');
const SESSION = process.env.HORDE_SESSION || `hordeshooter-newcomer-${process.pid}`;
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/hordeshooter.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const MAX = 60 * Number(arg('--max-secs', '900'));
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
const rd = romdev({ session: SESSION, agent: 'hordeshooter-newcomer' });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => rd.bye(130));
for (const ev of ['unhandledRejection', 'uncaughtException']) process.on(ev, (e) => { console.error(e); rd.bye(3); }); /* a script error still tears the host down */
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const EVERY = 9, DELAY = 2; /* a decision every 9 frames (150 ms), on the look 2 back (0.3 s) */
/* what the person reads at every look: the picture (nc.look) and, for the gate's own notes, the counters it sampled
   between decisions (reading a field changes nothing in the game) */
const FIELDS = ['nc.look', 'game.ticks', 'shell.screen', 'game.crew', 'game.slow', 'game.kills'];

/* The person, sent to romdev as source (self-contained: it uses nothing from this module). A generator that yields the
   pad and the frames to hold it and is handed the fields read after them: one decision every EVERY frames on the look
   DELAY back (its own history, so the frames spent on the pause and on the pictures are not looks), a button tapped for
   its first 2 frames then let go while the sticks stay where they are, the pause and resume at 40 s, and the pictures
   (pause, 60 s, the open hatch) each one frame stepped and then taken, all on the same frames as when the gate drove
   them request by request. Its own random numbers (the same generator and seed as before). */
function person(limit, hatchSecs, EVERY, DELAY) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ST_PLAY = 0, ST_OVER = 1, ST_HATCH = 4;
  const A = 16 / 9, NE = 16, E0 = 18, P0 = E0 + 2 * NE; /* nc.look layout (games/hordeshooter/main.c) */
  const BUTTONS = ['north', 'south', 'east', 'west', 'l', 'r', 'start', 'select'];
  const r = { paused: 0, resumed: 0, overruns: 0, picks: 0, dashes: 0, blasts: 0, stuck: 0, crewMax: 0, crewLate: 0, slowSeen: 0, cardsSeen: 0, hatchAt: -1, floor: 0, shots: [] };
  let shotNext = null;
  /* a picture is one frame stepped and then taken: the frame is a hold of 1, the picture rides on the next yield */
  const y = (o) => { if (shotNext) { o.shot = true; r.shots.push(shotNext); shotNext = null; } return o; };
  function* play() {
    let k = yield null;
    let seed = 0x5eed3, f = 0;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const seen = [], trace = [];
    let aimErr = 0, moveErr = 0, cardWait = 0, unstick = 0, ux = 0, uy = 0, lastState = ST_PLAY, pauseDone = false, wx = 0, wy = 0, still = 0, wander = rand() * 6.28;
    let nextTrace = 600, shot60 = false, nextSample = 0, hatchShot = false; /* (decisions are 9 frames apart: these go by thresholds) */
    while (f < limit) {
      const look = k['nc.look'].map(Number);
      seen.push(look);
      const o = seen.length > DELAY ? seen.shift() : seen[0];
      const state = look[0];
      r.floor = look[1];
      if (look[1] >= 1) break; /* floor 2: the first floor is done */
      if (state === ST_OVER && lastState !== ST_OVER) r.overruns++;
      if (state === ST_HATCH && r.hatchAt < 0) r.hatchAt = f;
      lastState = state;
      if (hatchSecs && r.hatchAt >= 0 && f - r.hatchAt > 60 * hatchSecs) break;
      if (!pauseDone && f > 60 * 40 && state === ST_PLAY) { /* a pause and back: Start, the pause menu, back out of it */
        k = yield y({ ports: [{ start: true }, {}], hold: 4 });
        k = yield y({ ports: [{}, {}], hold: 8 + 20 });
        r.paused = +k['game.ticks'];
        r.pauseScreen = +k['shell.screen'];
        k = yield y({ hold: 1 }); shotNext = 'pause';
        k = yield y({ ports: [{ east: true }, {}], hold: 4 });
        k = yield y({ ports: [{}, {}], hold: 8 + 30 });
        r.resumed = +k['game.ticks'] > r.paused ? 1 : 0;
        pauseDone = true;
      }
      if (f >= nextSample) {
        nextSample += 60;
        const crew = +k['game.crew'];
        r.crewMax = Math.max(r.crewMax, crew);
        if (f > 60 * 30) r.crewLate = Math.max(r.crewLate, crew);
        if (look[7]) { r.cardsSeen++; if (+k['game.slow']) r.slowSeen++; }
      }
      const mu = o[3], mv = o[4], hp = o[5], down = o[6] > 0;
      const p0 = {};
      aimErr = clamp(aimErr + (rand() - 0.5) * 0.05, -0.21, 0.21); /* up to 12 degrees, wandering */
      moveErr = clamp(moveErr + (rand() - 0.5) * 0.12, -0.35, 0.35);
      if (!down) {
        /* move: away from the enemies close round, toward a gem or power-up when the way is clear, to the marker once it shows */
        let mx = 0, my = 0, nearest = 1e9, nu = 0, nv = 0, close = 0;
        for (let i = 0; i < NE; i++) {
          const eu = o[E0 + 2 * i], ev = o[E0 + 2 * i + 1];
          if (eu < 0) continue;
          const dx = (mu - eu) * A, dy = mv - ev, d = Math.hypot(dx, dy) + 1e-4;
          if (d < nearest) nearest = d, nu = eu, nv = ev;
          if (d < 0.12) close++;
          const R = 0.24;
          if (d < R) mx += (dx / d) * (R - d) / R, my += (dy / d) * (R - d) / R;
        }
        if (o[12] >= 0) { const dx = (mu - o[12]) * A, dy = mv - o[13], d = Math.hypot(dx, dy) + 1e-4; if (d < 0.32) mx += (dx / d) * 1.5 * (0.32 - d) / 0.32, my += (dy / d) * 1.5 * (0.32 - d) / 0.32; }
        const gu = o[P0], gv = o[P0 + 1];
        if (gu >= 0 && nearest > 0.1) { const dx = (gu - mu) * A, dy = gv - mv, d = Math.hypot(dx, dy) + 1e-4; if (d < 0.3) mx += (dx / d) * 0.5, my += (dy / d) * 0.5; }
        if (o[8]) { const dx = (o[9] - mu) * A, dy = o[10] - mv, d = Math.hypot(dx, dy) + 1e-4; mx += (dx / d) * 1.5, my += (dy / d) * 1.5; } /* STEP IN */
        if (Math.hypot(mx, my) < 0.15) { wander += (rand() - 0.5) * 0.4; mx += Math.cos(wander) * 0.4, my += Math.sin(wander) * 0.4; } /* nothing pressing: drift round */
        /* walked into a wall or a crate (the ground stops going by): turn away for a second */
        const moved = Math.hypot(o[15] - wx, o[16] - wy);
        wx = o[15], wy = o[16];
        if (unstick > 0) { unstick--; mx = ux, my = uy; }
        else if (Math.hypot(mx, my) > 0.3 && moved < 0.05) { if (++still > 4) { still = 0; const s = rand() < 0.5 ? 1 : -1; ux = -my * s + (rand() - 0.5) * 0.5, uy = mx * s + (rand() - 0.5) * 0.5; unstick = 10; r.stuck++; } }
        else still = 0;
        const ml = Math.hypot(mx, my);
        if (ml > 0.05) { const a = Math.atan2(my, mx) + moveErr + (rand() - 0.5) * 0.3; p0.axes = { lx: Math.cos(a), ly: Math.sin(a) }; }
        /* aim: the nearest enemy, or the boss when nothing is close; aiming fires */
        let tu = -1, tv = -1;
        if (nearest < 1e8) tu = nu, tv = nv;
        if (o[12] >= 0 && nearest > 0.15) tu = o[12], tv = o[13];
        if (tu >= 0) {
          const a = Math.atan2(tv - mv, (tu - mu) * A) + aimErr + (rand() - 0.5) * 0.17;
          p0.axes = { ...(p0.axes || {}), rx: Math.cos(a), ry: Math.sin(a) };
        }
        if (nearest < 0.05 && o[14] && rand() < 0.25 && ml > 0.05) { p0.r = true; r.dashes++; } /* a close one: dash away, some of the time */
        if (close >= 8 && rand() < 0.15) { p0.l = true; r.blasts++; }                           /* a thick crowd: a blast */
        if (o[7]) { /* the cards: read them a moment, then pick one */
          if (++cardWait > 7 + Math.floor(rand() * 4)) { p0[['west', 'north', 'east'][Math.floor(rand() * 3)]] = true; cardWait = 0; r.picks++; }
        } else cardWait = 0;
      }
      /* the decision: the input held for the frames until the next one (a button tapped for its first 2 frames) */
      if (BUTTONS.some((b) => p0[b])) {
        const rest = Object.fromEntries(Object.entries(p0).filter(([key]) => !BUTTONS.includes(key)));
        k = yield y({ ports: [p0, {}], hold: 2 });
        k = yield y({ ports: [rest, {}], hold: EVERY - 2 });
      } else k = yield y({ ports: [p0, {}], hold: EVERY });
      f += EVERY;
      if (f >= nextTrace) nextTrace += 600, trace.push({ s: f / 60, state, floor: look[1], wave: look[2], hp: +hp.toFixed(0), onscreen: look[17], kills: +k['game.kills'], crew: +k['game.crew'] });
      if (f >= 60 * 60 && !shot60) { shot60 = true; k = yield y({ hold: 1 }); shotNext = 't60'; }
      if (state === ST_HATCH && r.hatchAt >= 0 && f - r.hatchAt >= 120 && !hatchShot) { hatchShot = true; k = yield y({ hold: 1 }); shotNext = 'hatch'; }
    }
    r.secs = f / 60;
    return { r, trace, f };
  }
  const it = play();
  it.next();
  return (k) => {
    const n = it.next(k);
    return n.done ? y({ stop: true, result: n.value }) : n.value;
  };
}

async function run(backend, tag, { idle = false, cmds = [], hatchSecs = 0, limit = MAX } = {}) {
  const calls0 = romdevCalls();
  await rd.load(CART, backend);
  await rd.step(60);
  for (const c of cmds) await rd.tool('wasm', { op: 'command', text: c });
  /* the title's Play, the join screen's seat for P1 (and a second pad's, never touched again), Start: one input schedule */
  const menu = await rd.seq([
    [{ south: true }, 4], [{}, 8], [{}, 20], /* the title: Play */
    [{ south: true }, 4], [{}, 8],           /* the join screen: P1 takes a seat */
    ...(idle ? [[{}, 4, { south: true }], [{}, 8]] : []), /* a second pad takes one */
    [{ start: true }, 4], [{}, 8], [{}, 30], /* play */
  ], { fields: ['shell.players', 'shell.screen'] });
  /* the floor, one request: the person plays until floor 2, the frame budget, or (controls) hatchSecs past the open hatch */
  const p = await rd.policy(person, { fields: FIELDS, every: EVERY, maxFrames: limit + 600, timeoutMs: 1000, shots: { dir: OUT, prefix: `${backend}-${tag}-look` } }, limit, hatchSecs, EVERY, DELAY);
  if (!p.result) { console.error(`the policy ended without the person's verdict (${JSON.stringify(p.stopped)})`); await rd.bye(3); }
  const { r: b, trace, f } = p.result;
  /* the pictures, by the names they had */
  (p.shots || []).forEach((s, i) => renameSync(s.path, join(OUT, `${backend}-${tag}-${b.shots[i]}.png`)));
  const r = { seats: +menu.fields['shell.players'], screen0: +menu.fields['shell.screen'], ...b };
  delete r.shots;
  await rd.step(90); /* the pads let go (the policy releases them), 1.5 s */
  await rd.shot(join(OUT, `${backend}-${tag}-end.png`));
  const end = (await rd.seq([[{}, 0]], { fields: ['game.state', 'floor.level', 'game.kills', 'player.level'] })).fields;
  Object.assign(r, { state: +end['game.state'], floor: +end['floor.level'], kills: +end['game.kills'], level: [...end['player.level']].map(Number)[0] });
  writeFileSync(join(OUT, `${backend}-${tag}.json`), JSON.stringify({ r, trace }, null, 1));
  console.log(`  ${backend} ${tag}: floor ${r.floor + 1} after ${r.secs.toFixed(0)} s (hatch open at ${r.hatchAt < 0 ? '-' : (r.hatchAt / 60).toFixed(0) + ' s'}), ${r.kills} kills, level ${r.level}, overrun ${r.overruns} times, ${r.picks} cards picked, ${r.dashes} dashes, ${r.blasts} blasts, turned off a wall ${r.stuck} times`);
  await rd.tool('host', { op: 'shutdown' });
  r.requests = romdevCalls() - calls0;
  console.log(`  ${backend} ${tag}: ${r.requests} romdev requests for ${f} frames (${p.looks} policy looks)`);
  return r;
}

const ONLY = arg('--only', ''); /* alone | idle | control | crew (the idle_crew control alone): one leg (each is long) */
const CTL_ONLY = process.argv.includes('--control-only') || ONLY === 'control' || ONLY === 'crew', NO_CTL = process.argv.includes('--no-control') || ONLY === 'alone' || ONLY === 'idle', NO_IDLE = process.argv.includes('--no-idle') || ONLY === 'alone';
const NO_ALONE = ONLY === 'idle';
for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (!CTL_ONLY) {
    if (!NO_ALONE) {
      const a = await run(backend, 'alone');
      check('power-on to the yard: Play, join, Start', a.seats === 1 && a.screen0 === 3, `${a.seats} seat, screen ${a.screen0}`);
      check('pause and resume', a.paused > 0 && a.pauseScreen !== 3 && a.resumed === 1, `paused at tick ${a.paused} (screen ${a.pauseScreen}), resumed ${a.resumed}`);
      check('a newcomer with human error finishes the Yard and steps down to floor 2', a.floor >= 1, `floor ${a.floor + 1} after ${a.secs.toFixed(0)} s, overrun ${a.overruns} times`);
      check('alone: the yard slows while the cards are up', a.cardsSeen > 0 && a.slowSeen > 0, `slow on ${a.slowSeen} of ${a.cardsSeen} card looks`);
    }
    if (!NO_IDLE) {
      const b = await run(backend, 'idle-seat', { idle: true });
      check('idle seat: the same newcomer still finishes the Yard (nothing holds the way down)', b.seats === 2 && b.floor >= 1, `${b.seats} seats, floor ${b.floor + 1} after ${b.secs.toFixed(0)} s, overrun ${b.overruns} times`);
      check('idle seat: the horde is sized for the one person playing', b.crewLate === 1, `game.crew ${b.crewLate} after 30 s (2 at most before: ${b.crewMax})`);
      check('idle seat: the yard slows while that person\'s cards are up', b.cardsSeen > 0 && b.slowSeen > 0, `slow on ${b.slowSeen} of ${b.cardsSeen} card looks`);
    }
  }
  if (!NO_CTL) {
    const c = ONLY === 'crew' ? null : await run(backend, 'control-no-marker', { cmds: ['sw no_marker 1'], hatchSecs: 90 });
    if (c) check('control: sw no_marker 1, the way down is open but not found in 90 s', c.hatchAt >= 0 && c.floor === 0, `hatch open at ${c.hatchAt < 0 ? '-' : (c.hatchAt / 60).toFixed(0) + ' s'}, floor ${c.floor + 1} at ${c.secs.toFixed(0)} s`);
    if (!NO_IDLE) {
      const d = await run(backend, 'control-idle-crew', { idle: true, cmds: ['sw idle_crew 1'], hatchSecs: 120 });
      check('control: sw idle_crew 1, the horde is sized for the idle seat too and never slows', d.crewLate === 2 && d.slowSeen === 0, `game.crew ${d.crewLate}, slow on ${d.slowSeen} of ${d.cardsSeen} card looks`);
      check('control: sw idle_crew 1, the idle soldier holds the person back from the open hatch', d.hatchAt >= 0 && d.floor === 0, `hatch open at ${d.hatchAt < 0 ? '-' : (d.hatchAt / 60).toFixed(0) + ' s'}, floor ${d.floor + 1} at ${d.secs.toFixed(0)} s`);
    }
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
