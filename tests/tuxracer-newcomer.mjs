// A newcomer's Cup, on the cart through romdev, GL and WebGPU, by the pad and the screen alone. From power-on A takes
// the title's first row (the Cup), A on the Cup's card races its first course (Bunny Hill); the walk-in plays hands off.
// Racing, the newcomer steers by what the view draws ahead (cue.trees, cue.herring: the trees and herring in view, read
// from the debug fields the game draws them from), as a person does: a look every 100 ms, acted on 0.3 s late, aimed with
// a hand that wanders (seeded noise of about a twentieth of the screen), now and then a look away (no input for a
// moment). It heads for the nearest herring it sees, swerves from a tree it is about to hit, and paddles (A) while the
// speedometer reads under 25 km/h. The results' prompt (A) goes back to the Cup's card, and the next attempt or race.
// The goal: pass the Cup's first race (the game's own verdict, cup.won, against the requirements the card and the HUD
// show) and find the second race open; then each later race passed within the Cup's lives. The card's requirements and
// the HUD's count toward them are read too (cup.need_herring, cup.need_time).
// The race runs inside romdev as one input({op:'policy'}) request: romdev reads the fields every LOOK frames and runs the
// newcomer below in its sandbox (same looks, reaction delay, seeded hand and decisions), so a race is about a dozen
// requests, not one or two a look.
// Controls, which must fail: the original's rule for the Cup (opt cuprule original: every herring, near par), and the
// same newcomer with the herring and trees not drawn (hide items, hide trees: nothing on screen to read).
//   node tests/tuxracer-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--no-controls | --controls-only] [--measure]   (--measure: each Cup race once, the
//   numbers a requirement is set from, under the original's rule so nothing advances)
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/tuxracer-newcomer');
const SESSION = process.env.TUXRACER_SESSION || 'tuxracer-newcomer', AGENT = process.env.TUXRACER_AGENT || 'tuxracer-newcomer';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/tuxracer.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too
const rd = romdev({ session: SESSION, agent: AGENT });
const { tool, bye, cmd, step } = rd;
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => bye(130));
const press = (p) => rd.seq([[p, 4], [{}, 20]], { fields: ['game.state', 'cup.race'] });
const ST_TITLE = 0, ST_CUP = 2, ST_RACING = 6, ST_RACE_OVER = 8;
const LOOK = 6, LATE = 18, RACE_S = 180, LIVES = 4; // LATE a multiple of LOOK: the look acted on is three looks old
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };

/* The newcomer, sent to romdev as source (it runs in romdev's sandbox, so it is self-contained: everything it uses is
 * here or in P). romdev reads the fields at each look and the newcomer picks the pad for the next LOOK frames; the
 * whole race is one input({op:'policy'}) request. P: {LOOK, LATE, ST_RACING, seed, shotAt (0: none)}. */
function newcomer(P) {
  /* a seeded hand: noise in [-1, 1] summed (about normal), and a coin */
  let s = P.seed >>> 0;
  const u = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const noise = () => (u() + u() + u() - 1.5) / 1.5, coin = (p) => u() < p;
  /* the newcomer's choice from one look: where to aim (screen thousandths) */
  const aim = (look) => {
    const t = look.trees, h = look.herring;
    /* a tree it is about to hit: big on screen, low in the view, near the middle where Tux is heading */
    for (let i = 0; i < 8; i++) {
      const x = t[i * 3], y = t[i * 3 + 1], w = t[i * 3 + 2];
      if (x < 0) break;
      if (y > 600 && Math.abs(x - 500) < w / 2 + 70) return x < 500 ? 500 + w / 2 + 120 : 500 - w / 2 - 120;
    }
    /* the nearest herring it sees, unless it is already off to the side and behind the turn */
    for (let i = 0; i < 8; i++) {
      const x = h[i * 3], y = h[i * 3 + 1];
      if (x < 0) break;
      if (Math.abs(x - 500) < 380 && y > 380) return x;
    }
    return 500;
  };
  const back = P.LATE / P.LOOK, seen = [];
  let lapse = 0, shot = false;
  return (f, _h, t) => {
    /* the frame the 20 s picture is taken on: one frame with the pad as held, not a look */
    if (P.shotAt && !shot && t.frame === P.shotAt) { shot = true; return { hold: 1 }; }
    if (+f['game.state'] !== P.ST_RACING) return { stop: true };
    seen.push({ trees: f['cue.trees'], herring: f['cue.herring'] });
    if (seen.length > back + 1) seen.shift();
    const look = seen.length > back ? seen[0] : null;                       /* acted on 0.3 s late */
    const kmh = +f['tux.speed'] * 3.6;
    const b = {};
    if (lapse > 0) lapse--;
    else if (coin(0.04)) lapse = 3;                                          /* looked away for a moment */
    else if (look) {
      const x = aim(look) + noise() * 50;
      if (x < 470) b.left = true; else if (x > 530) b.right = true;
    }
    if (kmh < 25) b.south = true;                                            /* the speedometer reads slow: paddle */
    return { ports: [b], hold: P.LOOK };
  };
}

const RESULT = ['game.state', 'race.finished', 'race.time', 'race.herring', 'race.tree_hits', 'cup.won', 'cup.lives'];
/** the cart's whole debug state in one call */
const snap = async () => { const d = await tool('wasm', { op: 'debugState' }); return Object.fromEntries((d.fields || []).map((f) => [f.name, f.values ?? f.value])); };
async function load(backend) {
  await rd.load(CART, backend);
  await step(240);
  await cmd('cup 0');                                                        /* a first Cup: race 1, full lives (a fresh save) */
}
/** one race from the Cup's card: A, the walk-in, the newcomer at the wheel, the results, A back to the card */
async function race(backend, cues, seed, tag) {
  const c = await snap();
  const r = { card: +c['game.state'], race: +c['cup.race'], need: +c['cup.need_herring'] };
  let st = +(await press({ south: true })).fields['game.state'];             /* the card's prompt: race */
  /* the walk-in, hands off: a look every 30 frames until racing */
  if (st !== ST_RACING) await step(1800, { fields: ['game.state'], stopWhen: { field: 'game.state', equals: ST_RACING, every: 30 } });
  const k = await snap();
  r.racing = +k['game.state'];
  r.need = +k['cup.need_herring'], r.limit = +k['cup.need_time'];
  await cmd(`hide items ${cues ? 0 : 1}`); await cmd(`hide trees ${cues ? 0 : 1}`);
  /* the race: a look every LOOK frames, inside romdev (the 20 s picture on the frame after the look at 20 s) */
  const shotAt = tag ? 1200 : 0;
  const p = await rd.policy(newcomer, {
    fields: ['game.state', 'cue.trees', 'cue.herring', 'tux.speed'], every: LOOK, maxFrames: RACE_S * 60 + (shotAt ? 1 : 0),
    ...(shotAt ? { shots: { dir: OUT, prefix: `${backend}-${tag}-policy`, at: [shotAt + 1] } } : {}),
  }, { LOOK, LATE, ST_RACING, seed, shotAt });
  if (p.shots?.length) renameSync(p.shots[0].path, join(OUT, `${backend}-${tag}-20s.png`));
  const e = await snap();
  r.over = +e['game.state'];
  r.finished = +e['race.finished'];
  r.time = +e['race.time'];
  r.herring = +e['race.herring'];
  r.trees = +e['race.tree_hits'][0];
  r.won = +e['cup.won'];
  r.lives = +e['cup.lives'];
  if (tag) await tool('frame', { op: 'stepAndShot', frames: 61, path: join(OUT, `${backend}-${tag}-results.png`) });
  else await step(60);
  const q = await press({ south: true });                                    /* the results' prompt: continue */
  const b = +q.fields['game.state'] === ST_CUP ? q
    : await step(120, { fields: ['game.state', 'cup.race'], stopWhen: { field: 'game.state', equals: ST_CUP, every: 30 } });
  r.back = +b.fields['game.state'];
  r.next = +b.fields['cup.race'];
  const d = `race ${r.race + 1}: ${r.time.toFixed(1)} s (limit ${r.limit.toFixed(0)}), ${r.herring} herring (${r.need} needed), ${r.trees} trees, ${r.won ? 'passed' : 'not passed'}, ${r.lives} lives, next race ${r.next + 1}`;
  console.log(`     ${backend} ${tag || ''} ${d} (${p.looks} looks, ${p.framesRun} frames, ${(p.wallMs / 1000).toFixed(0)} s)`);
  return { ...r, d };
}
const seedOf = (backend, race, attempt) => (backend === 'gl' ? 0x7a11 : 0x7a12) + race * 977 + attempt * 131;
const MEASURE = process.argv.includes('--measure');
const FROM = +arg('--from', '0'); // --from 1: start the Cup at its second race (cup 1), for a job split in halves
const PATH = !process.argv.includes('--controls-only'), CONTROLS = !process.argv.includes('--no-controls'); // a job's time limit: the two halves can run apart

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (MEASURE) {
    await load(backend);
    await cmd('opt cuprule original');
    await press({ south: true });
    for (let i = 0; i < 3; i++) for (let a = 0; a < 2; a++) { await cmd(`cup ${i}`); await step(10); await race(backend, true, seedOf(backend, i, a + 7), ''); }
    await tool('host', { op: 'shutdown' });
    continue;
  }
  if (PATH) {
  await load(backend);
  if (FROM) await cmd(`cup ${FROM}`);                                      /* a half job: the Cup from this race */
  const title = +(await rd.read('game.state'));
  const card = +(await press({ south: true })).fields['game.state'];      /* the title's first row: the Cup */
  check('power-on: the title, A opens the Cup', title === ST_TITLE && card === ST_CUP, `states ${title}, ${card}`);
  const tries = [[], [], []];
  for (let i = FROM, a = 0; i < 3 && a < LIVES; a++) {
    const r = await race(backend, true, seedOf(backend, i, a), `cup${i + 1}-try${a + 1}`);
    tries[i].push(r);
    if (r.over !== ST_RACE_OVER || r.back !== ST_CUP) break;
    if (r.won) { i++; a = -1; if (i < 3 && r.next !== i) break; }
    if (r.lives <= 0) break;
  }
  const one = tries[0];
  if (!FROM) check('the card and the HUD show what passes: herring needed and a time limit', one.length && one[0].need > 0 && one[0].limit > 0, one.length ? `${one[0].need} herring, ${one[0].limit} s` : 'no race');
  if (!FROM) check('the Cup\'s first race is passed by a first-timer, and the second race opens', one.some((r) => r.won === 1 && r.next === 1), one.map((r) => r.d).join('; '));
  for (const i of [1, 2].filter((i) => i >= FROM)) check(`Cup race ${i + 1} is passed within the Cup's lives`, tries[i].some((r) => r.won === 1), tries[i].map((r) => r.d).join('; ') || 'not reached');
  await tool('host', { op: 'shutdown' });
  }
  /* controls: the original's rule; the cues not drawn */
  if (CONTROLS) for (const [name, setup, cues] of [['the original rule (every herring, near par)', 'opt cuprule original', true], ['the herring and trees not drawn', '', false]]) {
    await load(backend);
    if (setup) await cmd(setup);
    await press({ south: true });
    const r = await race(backend, cues, seedOf(backend, 0, 0), cues ? 'control-rule' : 'control-blind');
    check(`control: ${name}, the first race is not passed`, r.won !== 1 && r.next === 0, r.d);
    await tool('host', { op: 'shutdown' });
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await bye(fail ? 1 : 0);
