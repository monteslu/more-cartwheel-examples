// Street Toughs, a newcomer's first stage, on the cart through romdev, GL and WebGPU, by the pad and the screen alone. From
// power-on the title's Play, the join screen's join and Start, the select's "attack: ready"; then stage 1 (Back Alley)
// played from what the picture shows: the enemies standing inside it, the fighter's own place, the GO arrow when a wave is
// done, food lying in the street (nc.look, set from what is drawn). No route, no wave list, no enemy that is not on screen.
// The player is a person, not a perfect bot: it acts on what the screen showed 0.3 s before (reaction delay), judges an
// enemy's depth in the street wrong by up to 0.35 m and its distance by up to 0.25 m (the error wanders, as a person's
// read of a picture does), mashes attack at a person's pace with a kick now and then, turns late, and stops to look round
// now and then. A pause and a resume on the way.
//   alone: STAGE CLEAR (the Foreman beaten) inside 10 minutes of play, with a life still in hand (a newcomer's first
//   stage is not won on the last life).
//   idle seat: a second pad joins and never touches anything again; the select counts it out and the stage still clears.
// Controls, which must fail: the same person on the first stage as it shipped before (sw old_stage1 1: its crowd hitting
// as hard as the later stages' and its bruiser at full health) wins it only on the last life, if at all; in a harder
// game (sw dmg 300: every blow on a fighter does three times its damage) it runs out of lives.
// Ranges, not loops: the menu presses are input schedules, and the wait on the select and the stage are one
// input({op:'policy'}) run each side of the pause (the pause and resume are input schedules between them): romdev reads
// the fields every look and runs the person below in its sandbox, the same decisions on the same frames as the loop of a
// read and a request a decision it replaces (its state, the seeded generator too, carried across the pause), a few dozen
// romdev requests a run instead of thousands.
//   node tests/brawler-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--no-control | --control-only] [--no-idle]
import { romdev } from './lib/romdev.mjs';
import { romdevCalls } from './lib/romdev-url.mjs';
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/brawler-newcomer');
const SESSION = process.env.BRAWLER_SESSION || `brawler-newcomer-${process.pid}`;
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/brawler.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const MAX = 60 * Number(arg('--max-secs', '600'));
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: 'brawler-newcomer' });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => rd.bye(130));
for (const ev of ['unhandledRejection', 'uncaughtException']) process.on(ev, (e) => { console.error(e); rd.bye(3); }); /* a script error still tears the host down */
const one = async (n) => +(await rd.read(n));
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const PLAY = 0, CLEAR = 1, OVER = 2, WIN = 3; /* game.phase */
const LIVES = 3; /* lives a fighter starts with besides the one in play */
const won = (r) => r.phase === CLEAR && r.lost < LIVES; /* the stage cleared with a life still in hand */
const EVERY = 9, DELAY = Number(arg('--delay', '2')); /* a decision every 9 frames (150 ms), on the look 2 back (0.3 s) */
const ERR = Number(arg('--err', '1')), REST = !process.argv.includes('--no-rest'); /* diagnostics only: scale the misread, never rest from mashing */
const FIELDS = ['nc.look', 'pick.on', 'game.wave', 'game.kills', 'game.hits', 'game.boss_phase', 'game.phase'];

/* The person, sent to romdev as source (self-contained); S is all its state, carried out and back in across the pause.
   On the select: a look every 30 frames until the select is gone (20 s at most). On the street: one decision every 9
   frames on the look DELAY back; the input held for the 9 frames (a button tapped for its first 2 frames, then let go
   while the stick stays where it is); after each decision the trace every 10 s and the picture at 60 s (one frame on, as
   a step-and-shot took it). It stops for the pause (the gate presses it) and at the end of the stage. */
function person(C, S) {
  const { PLAY, CLEAR, OVER, WIN, EVERY, DELAY, ERR, REST, MAX } = C;
  const S_DOWN = 9, S_FALL = 8, S_DEAD = 11, S_GETUP = 10; /* bstate: enemies lying or going down are not a target */
  const BUTTONS = ['north', 'south', 'east', 'west', 'l', 'r', 'start', 'select'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = () => ((S.seed = (S.seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const end = (shot) => ({ stop: true, shot, result: S });
  return (x) => {
    if (S.tapRest) { const p = S.tapRest; S.tapRest = null; return { ports: [p, {}], hold: EVERY - 2 }; }
    if (S.select) { /* the select counts an idle seat out */
      if (S.w < 60 * 20 && x['pick.on'] === 1) { S.w += 30; return { hold: 30 }; }
      S.select = false; S.selectLeft = x['pick.on'];
    }
    if (S.afterAct) { /* what the loop did after a decision's frames, at the frame they end */
      S.afterAct = false;
      if (S.f >= S.nextTrace) S.nextTrace += 600, S.trace.push({ s: S.f / 60, phase: S.phase, wave: x['game.wave'], kills: x['game.kills'], hp: +S.hp.toFixed(1), lives: S.look[5], cam: +S.look[9].toFixed(1), hits: x['game.hits'], boss: x['game.boss_phase'] });
      if (S.f >= 60 * 60 && !S.shot60) { S.shot60 = true; S.snap = true; return { hold: 1 }; }
    }
    const snap = S.snap; S.snap = false;
    let o, look;
    if (S.pendingO) { o = S.pendingO; look = S.look; S.pendingO = null; } /* back from the pause: the decision it held */
    else {
      if (S.f >= MAX) return end(snap);
      look = x['nc.look'];
      S.seen.push(look);
      o = S.seen.length > DELAY ? S.seen.shift() : S.seen[0];
      S.phase = look[0];
      if (S.phase === CLEAR || S.phase === OVER || S.phase === WIN) return end(snap);
      if (S.lastLives >= 0 && look[5] < S.lastLives) S.lost += S.lastLives - look[5];
      S.lastLives = look[5];
      if (!S.pauseDone && S.f > 60 * 40 && S.phase === PLAY) { S.pendingO = o; S.look = look; return end(snap); } /* a pause and back: the gate's */
    }
    const [, , px, pz, hp, , pst, face, go] = o;
    /* the error of a person's read of the picture: it wanders, a little each look */
    S.errZ = clamp(S.errZ + (rand() - 0.5) * 0.12 * ERR, -0.35 * ERR, 0.35 * ERR);
    S.errX = clamp(S.errX + (rand() - 0.5) * 0.1 * ERR, -0.25 * ERR, 0.25 * ERR);
    let tgt = null, bd = 1e9;
    for (let k = 0; k < 8; k++) {
      const ex = o[11 + k * 3], ez = o[12 + k * 3], st = o[13 + k * 3];
      if (st < 0 || st === S_DOWN || st === S_FALL || st === S_DEAD || st === S_GETUP) continue;
      const d = (ex - px) ** 2 + 3 * (ez - pz) ** 2;
      if (d < bd) bd = d, tgt = { x: ex + S.errX, z: ez + S.errZ };
    }
    let food = null;
    for (let k = 0; k < 3; k++) if (o[37 + k * 3] === 0) food = { x: o[35 + k * 3], z: o[36 + k * 3] }; /* an apple: food */
    const p0 = {};
    let lx = 0, ly = 0;
    if (S.hold > 0) S.hold--; /* a look round: hands off for a moment */
    else if (rand() < 0.025) S.hold = 4 + Math.floor(rand() * 4);
    else if (food && hp < 55) { /* hurt, and food on the street: go and get it */
      const dx = food.x - px, dz = food.z - pz;
      lx = Math.abs(dx) > 0.3 ? Math.sign(dx) : 0; ly = Math.abs(dz) > 0.25 ? Math.sign(dz) : 0;
    } else if (tgt) {
      S.noFoe = 0;
      const side = px < tgt.x ? -1 : 1, dx = tgt.x + side * 0.8 - px, dz = tgt.z - pz;
      lx = Math.abs(dx) > 0.3 ? Math.sign(dx) : 0; ly = Math.abs(dz) > 0.2 ? Math.sign(dz) : 0;
      const fx = (tgt.x - px) * face;
      if (fx < -0.1 && Math.abs(tgt.x - px) < 2) { /* turned away from it: turn round, a beat late */
        if (S.turnLate++ > 1) lx = Math.sign(tgt.x - px);
      } else S.turnLate = 0;
      /* a newcomer mashes as soon as an enemy is close in front, near enough in the street's depth (the blow's lane
         assist does the rest, or it whiffs) */
      const inReach = fx > -0.3 && fx < 1.8 && Math.abs(tgt.z - pz) < 0.7;
      if (inReach) {
        if (S.rest > 0) S.rest--;
        else { /* a tap a decision at most: a person's mashing pace */
          const r2 = rand();
          if (r2 < 0.14) p0.north = true; else if (r2 < 0.18) p0.south = true; else p0.west = true;
          if (REST && ++S.mash >= 4 + Math.floor(rand() * 3)) S.mash = 0, S.rest = 1 + Math.floor(rand() * 2); /* a combo, a breath */
        }
        if (Math.abs(dx) < 0.5) lx = 0;
      }
    } else { /* nobody to fight on screen: the GO arrow (or a quiet street) says walk on */
      S.noFoe++;
      if (go || S.noFoe > 8) { lx = 1; ly = Math.abs(pz) > 0.4 ? -Math.sign(pz) : 0; }
    }
    if (pst === S_DOWN || pst === S_FALL) lx = ly = 0;
    if (lx || ly) p0.axes = { lx, ly };
    if (p0.west || p0.north || p0.south) S.presses++;
    S.hp = hp; S.look = look; S.f += EVERY; S.afterAct = true;
    if (BUTTONS.some((b) => p0[b])) { /* a button tapped for 2 frames, then let go while the stick stays */
      S.tapRest = Object.fromEntries(Object.entries(p0).filter(([k]) => !BUTTONS.includes(k)));
      return { ports: [p0, {}], hold: 2, shot: snap };
    }
    return { ports: [p0, {}], hold: EVERY, shot: snap };
  };
}

async function run(backend, tag0, { idle = false, cmds = [] } = {}) {
  const tag = tag0 + arg('--tag', ''); /* (diagnostic runs keep their own frames) */
  const calls0 = romdevCalls();
  await rd.load(CART, backend, { gpuPower: 'low-power' });
  const intro = [[{ south: true }, 4], [{}, 8 + 20] /* the title: Play */, [{ south: true }, 4], [{}, 8] /* the join screen: P1 takes a seat */];
  if (idle) intro.push([{}, 4, { south: true }], [{}, 8]); /* a second pad takes one, and is never touched again */
  intro.push([{ start: true }, 4], [{}, 8 + 30]); /* play: the character select */
  if (cmds.length) { await rd.step(60); for (const c of cmds) await rd.cmd(c); } else intro.unshift([{}, 60]);
  const s = await rd.seq(intro, { fields: ['shell.players', 'pick.on'] });
  const r = { seats: s.fields['shell.players'], select: s.fields['pick.on'], paused: 0, resumed: 0, lost: 0, presses: 0, picked: 0 };
  await rd.seq([[{ west: true }, 4], [{}, 8]]); /* attack: ready (the card's prompt) */
  const C = { PLAY, CLEAR, OVER, WIN, EVERY, DELAY, ERR, REST, MAX };
  let S = { seed: 0x5eed7, f: 0, w: 0, select: true, selectLeft: -1, seen: [], trace: [], errZ: 0, errX: 0, hold: 0, mash: 0, rest: 0, lastLives: -1, noFoe: 0,
    pauseDone: false, phase: PLAY, turnLate: 0, nextTrace: 600, shot60: false, snap: false, afterAct: false, tapRest: null, pendingO: null, look: null, hp: 0, lost: 0, presses: 0 };
  const shots = { dir: OUT, prefix: `${backend}-${tag}-t60` };
  let p = await rd.policy(person, { fields: FIELDS, every: EVERY, maxFrames: MAX + 60 * 25, shots }, C, S);
  S = p.result;
  const taken = [...(p.shots ?? [])];
  if (S.pendingO) { /* a pause and back: Start, the pause menu, back out of it */
    const a = await rd.seq([[{ start: true }, 4], [{}, 8 + 20]], { fields: ['game.ticks', 'shell.screen'] });
    r.paused = a.fields['game.ticks']; r.pauseScreen = a.fields['shell.screen'];
    await rd.shot(join(OUT, `${backend}-${tag}-pause.png`));
    const b = await rd.seq([[{ east: true }, 4], [{}, 8 + 30]], { fields: ['game.ticks'] });
    r.resumed = b.fields['game.ticks'] > r.paused ? 1 : 0;
    S.pauseDone = true;
    p = await rd.policy(person, { fields: FIELDS, every: EVERY, maxFrames: MAX - S.f + 60 * 5, shots }, C, S);
    S = p.result;
    taken.push(...(p.shots ?? []));
  }
  for (const sh of taken) renameSync(sh.path, join(OUT, `${backend}-${tag}-t60.png`));
  r.selectLeft = S.selectLeft; r.lost = S.lost; r.presses = S.presses;
  const f = S.f, trace = S.trace;
  r.phase = +p.fields['game.phase'];
  await rd.shot(join(OUT, `${backend}-${tag}-end.png`), r.phase === CLEAR ? 61 : 1);
  Object.assign(r, { secs: f / 60, kills: await one('game.kills'), hits: await one('game.hits'), wave: await one('game.wave'), boss: await one('game.boss_phase'),
    absent: [...(await rd.read('seat.absent'))].map(Number), crew: await one('game.crew'), unfair: await one('game.unfair') });
  writeFileSync(join(OUT, `${backend}-${tag}.json`), JSON.stringify({ r, trace }, null, 1));
  console.log(`  ${backend} ${tag}: phase ${r.phase} after ${r.secs.toFixed(0)} s, ${r.kills} kills, ${r.hits} hits landed of ${r.presses} presses, lives lost ${r.lost}, boss phase ${r.boss}`);
  await rd.tool('host', { op: 'shutdown' });
  r.requests = romdevCalls() - calls0;
  console.log(`  ${backend} ${tag}: ${r.requests} romdev requests for ${f} frames`);
  return r;
}
const ONLY = arg('--only', ''); /* alone | idle | control: one leg (each is long) */
const CTL_ONLY = process.argv.includes('--control-only') || ONLY === 'control', NO_CTL = process.argv.includes('--no-control') || ONLY === 'alone' || ONLY === 'idle', NO_IDLE = process.argv.includes('--no-idle') || ONLY === 'alone';
const NO_ALONE = ONLY === 'idle';
for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (!CTL_ONLY) {
    if (!NO_ALONE) {
      const a = await run(backend, 'alone');
      check('power-on to the stage: Play, join, Start, the select, attack to be ready', a.seats === 1 && a.select === 1 && a.selectLeft === 0, `${a.seats} seat, select up ${a.select}, left ${a.selectLeft === 0}`);
      check('pause and resume', a.paused > 0 && a.pauseScreen !== 3 && a.resumed === 1, `paused at tick ${a.paused} (screen ${a.pauseScreen}), resumed ${a.resumed}`);
      check('a newcomer with human error clears stage 1 with a life in hand', won(a), `phase ${a.phase} after ${a.secs.toFixed(0)} s, ${a.kills} kills, lives lost ${a.lost}, boss phase ${a.boss}`);
      check('no blow from off screen', a.unfair === 0, `game.unfair ${a.unfair}`);
    }
    if (!NO_IDLE) {
      const b = await run(backend, 'idle-seat', { idle: true });
      check('idle seat: counted out at the select', b.seats === 2 && b.selectLeft === 0 && b.absent[1] === 1 && b.crew === 1, `${b.seats} seats, seat.absent ${b.absent}, game.crew ${b.crew}`);
      check('idle seat: the same newcomer still clears stage 1 with a life in hand', won(b), `phase ${b.phase} after ${b.secs.toFixed(0)} s, ${b.kills} kills, lives lost ${b.lost}`);
    }
  }
  if (!NO_CTL) {
    const c = await run(backend, 'control-dmg300', { cmds: ['sw dmg 300'] });
    check('control: sw dmg 300, the same newcomer runs out of lives', c.phase === OVER, `phase ${c.phase} after ${c.secs.toFixed(0)} s, ${c.kills} kills, lives lost ${c.lost}`);
    const o = await run(backend, 'control-old-stage1', { cmds: ['sw old_stage1 1'] });
    check('control: sw old_stage1 1 (the first stage as it shipped), the same newcomer has no life in hand at the end', !won(o), `phase ${o.phase} after ${o.secs.toFixed(0)} s, ${o.kills} kills, lives lost ${o.lost}, boss phase ${o.boss}`);
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
