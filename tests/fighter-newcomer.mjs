// fighter on the cart through romdev, GL and WebGPU, by the pad, the way a first-time player would: from the title, by
// what the screen shows (Play, take a seat, Start, lock in), then a match against the computer played as a newcomer
// plays one (walk at the other fighter, mash punch and kick with whatever direction the thumb is on, try the fireball
// off the move list now and then, hold block a moment). The session opens on Easy: the select screen says so
// (game.difficulty 0), the newcomer lands a blow inside 10 seconds of FIGHT, and wins a match within three tries; after
// that win the computer steps up to Normal (game.difficulty 1).
// Then the arcade: from the select screen punch turns the mode to Arcade, lock in, and four fights follow (the three
// other fighters, then the mirror match), each result screen leading to the next. `sw cpu_hp 1` (the computer starts
// each round on one life) keeps that part short; the ladder must be cleared, every opponent met once.
// Controls that must fail: the same newcomer who only walks (no buttons) lands nothing in those 10 seconds; the arcade
// run without the mode press (Versus) clears no ladder.
// Ranges, not loops: the menu presses are input schedules, and each match is one input({op:'policy'}) run: romdev reads
// the fields every 4 frames and runs the newcomer below in its sandbox (the thumbs' generator state carried from match
// to match, so the run is the run it was), a few dozen romdev requests a run instead of tens of thousands.
//   node tests/fighter-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--part newcomer|arcade] (each part fits a GPU suite's time limit)
import { romdev } from './lib/romdev.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.FIGHTER_SESSION || `fighter-newcomer-${process.pid}`, OUT = join(ROOT, 'out/fighter-newcomer');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/fighter.wasc')));
const PART = arg('--part', 'all');
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: 'fg-fighter' });
const shot = (name, frames = 1) => rd.shot(join(OUT, name + '.png'), frames);
const press = (b, hold = 4, after = 8) => [[{ [b]: true }, hold], [{}, after]]; /* a press as input-schedule steps */
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };

/* the newcomer's thumbs (a fixed-seed generator, so a run is the same run) playing one match from FIGHT to the result
   screen, sent to romdev as source (self-contained). Every 4 frames: the blow check on the other fighter's life (what
   the loop read after each 4-frame hold), the result screen or the frame budget ends the match, else the thumbs pick the
   pad for the next 4 frames. The generator's state {r, q} comes in and goes back out, so the next match goes on with it. */
function match(LIMIT, buttons, st) {
  let r = st.r >>> 0;
  const q = st.q.slice();
  const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r >>> 8; };
  const thumbs = (toward) => { /* the pad state for the next 4 frames; toward: 'right' or 'left' */
    if (!q.length) {
      const k = rnd() % 100, away = toward === 'right' ? 'left' : 'right';
      if (k < 30) for (let i = 0; i < 2 + rnd() % 5; i++) q.push({ [toward]: true });
      else if (k < 70 && buttons) for (let i = 0; i < 2 + rnd() % 3; i++) { const d = [null, null, toward, 'down', 'up'][rnd() % 5], b = rnd() % 2 ? 'west' : 'south'; q.push({ ...(d ? { [d]: true } : {}), [b]: true }, d ? { [d]: true } : {}); }
      else if (k < 78 && buttons) q.push({ down: true }, { down: true, [toward]: true }, { [toward]: true, west: true }, {}); /* the fireball, sloppily */
      else if (k < 84 && buttons) q.push({ east: true }, { east: true }, { east: true });
      else if (k < 90) q.push({ [away]: true }, { [away]: true });
      else q.push({}, {});
    }
    return q.shift();
  };
  let first = -1, fightAt = -1, hp0 = null;
  return (x, h, t) => {
    const frames = t.frame;
    if (hp0 === null) hp0 = x['sim.hp'][1];
    else if (first < 0 && fightAt >= 0 && x['sim.hp'][1] < hp0) first = frames - fightAt;
    if (frames >= LIMIT || x['game.panel'] === 2) return { stop: true, result: { first, frames, st: { r, q } } };
    if (x['game.phase'] === 1 && fightAt < 0) fightAt = frames;
    const pos = x['sim.pos'];
    return { ports: [thumbs(pos[2] > pos[0] ? 'right' : 'left'), {}], hold: 4 };
  };
}
const newcomer = (seed, buttons) => ({ buttons, st: { r: seed >>> 0, q: [] } });

/* a match played by the newcomer from FIGHT to the result screen: frames to the first blow landed, who won */
async function play(thumbs, limit = 60 * 150) {
  const p = await rd.policy(match, { fields: ['game.panel', 'game.phase', 'sim.pos', 'sim.hp', 'sim.wins'], every: 4, maxFrames: limit + 4 }, limit, thumbs.buttons, thumbs.st);
  thumbs.st = p.result.st;
  return { first: p.result.first, frames: p.result.frames, wins: p.fields['sim.wins'], panel: p.fields['game.panel'] };
}

/* power-on to the select screen: the title's Play, the join screen's seat, Start (then any more steps) */
async function load(backend, more = [], fields) {
  await rd.load(CART, backend);
  return rd.seq([[{}, 60], ...press('south', 4, 8 + 20), ...press('south'), ...press('start', 4, 8 + 30), ...more], fields ? { fields } : {});
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (PART !== 'arcade') {
  const s = await load(backend, [], ['game.difficulty']);
  const diff0 = s.fields['game.difficulty'];
  await shot(`${backend}-select`);
  check('the session opens on Easy', diff0 === 0, `game.difficulty ${diff0}`);
  await rd.seq(press('south', 4, 8 + 30)); /* lock in */
  const thumbs = newcomer(0x5eed1234, true);
  let won = false, firstHit = -1, tries = 0;
  for (; tries < 3 && !won; tries++) {
    const m = await play(thumbs);
    if (tries === 0) { firstHit = m.first; }
    won = m.wins[0] === 2;
    await shot(`${backend}-result-${tries}`, 51); /* 50 frames on, then the picture (a step-and-shot of one frame) */
    console.log(`     match ${tries + 1}: first blow ${m.first} frames after FIGHT, wins ${m.wins}, ${m.frames} frames`);
    if (!won) await rd.seq(press('south', 4, 8 + 30));
  }
  check('the newcomer lands a blow inside 10 s of FIGHT', firstHit >= 0 && firstHit <= 600, `${firstHit} frames`);
  check('the newcomer wins a match within three tries', won, `${tries} match(es)`);
  const diff1 = +(await rd.read('game.difficulty'));
  check('after that win the computer steps up to Normal', won && diff1 === 1, `game.difficulty ${diff1}`);
  /* control: the same newcomer with no buttons lands nothing */
  await load(backend, press('south', 4, 8 + 30));
  const walker = await play(newcomer(0x5eed1234, false), 60 * 12);
  check('control: only walking lands no blow in 10 s', walker.first < 0 || walker.first > 600, `first blow ${walker.first}`);
  }
  if (PART === 'newcomer') continue;
  /* the arcade, and its control without the mode press */
  for (const [tag, mode] of [['arcade', true], ['arcade-control', false]]) {
    await load(backend);
    await rd.cmd('sw cpu_hp 1');
    if (mode) await rd.seq(press('west', 4, 8 + 10));
    await shot(`${backend}-${tag}-select`);
    await rd.seq(press('south', 4, 8 + 30));
    const th = newcomer(0xa4cade, true);
    for (let k = 0; k < 6; k++) {
      const m = await play(th, 60 * 60);
      let a = (await rd.step(50, { fields: ['arcade'] })).fields.arcade;
      if (k === 0 || a[2]) { await shot(`${backend}-${tag}-result-${k}`); a = await rd.read('arcade'); }
      if (a[2]) break;
      await rd.seq(press('south', 4, 8 + 30));
      if (m.panel !== 2) break;
    }
    const a = await rd.read('arcade');
    if (mode) check('arcade: four fights, the ladder cleared, every opponent met', a[0] === 1 && a[2] === 1 && a[1] === 4 && (a[3] & 16) && [0, 1, 2, 3].filter((d) => a[3] & (1 << d)).length === 3, `arcade ${a}`);
    else check('control: Versus clears no ladder', a[2] === 0, `arcade ${a}`);
  }
}
await rd.set({});
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
