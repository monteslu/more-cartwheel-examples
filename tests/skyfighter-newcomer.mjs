// A newcomer's first sorties, on the cart through romdev, by the pad and the screen alone. From power-on the d-pad
// picks the mission on the title's grid and A (guns) starts it; then the pilot flies at the cue the HUD puts on
// screen (the reticle on the selected target, the objective ahead, or the objective marker at the screen's edge),
// holds the guns down when the sight is on it, taps the missile when the reticle says LOCK, pulls up wings level on
// PULL UP (a beat past it going out) and
// drops flares on MISSILE INBOUND. The pilot is a person, not a perfect bot: it acts on what the screen showed 0.3 s
// before (reaction delay), its aim wanders by up to 3 % of the screen and jitters every look (aim error), and it
// overshoots, as a stick held a beat too long does.
//   Country Fair (mission 1): all twelve balloons down and the mission won inside 7 minutes.
//   Coastal Scramble (mission 4): bandits downed, and all ten interceptors cleared (the mission won) inside 7 minutes.
// Controls, which must fail: the same pilot with the stick never moved (guns and missile only, flying straight on);
// and the same pilot under the old rules (sw ram_crash 1: flying into a balloon ends the sortie; sw late_pull_up 1:
// PULL UP only 45 m above the ground), the build a newcomer could not finish.
// The sortie runs inside romdev as one input({op:'policy'}) call: romdev reads the HUD's cues and the mission every 9
// frames and runs the pilot below in its sandbox, so a sortie is about ten requests, not a request or two a look.
//   node tests/skyfighter-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--only fair|scramble]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/skyfighter-newcomer');
const SESSION = process.env.SKY_SESSION || 'skyfighter-newcomer', AGENT = process.env.SKY_AGENT || 'skyfighter-newcomer';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/skyfighter.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const ONLY = arg('--only', '');
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: AGENT });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => rd.bye(130));
const PLAY = 1, WIN = 3, LOST = 4, /* (the win is read as the goal's count too: a held A on the results screen moves on) */ EVERY = 9, DELAY = 2; /* a look every 9 frames (150 ms); the pilot acts on the look 2 back (0.3 s) */
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };

/* the mission's goal, as the gate judges it: Country Fair by its twelve balloons, Coastal Scramble by ten interceptors */
const GOALS = {
  fair: { field: 'mission.balloons', key: 'balloons', count: 12 },
  scramble: { field: 'mission.kills', key: 'kills', count: 10 },
};
const goal = (g, k) => { const n = +k[g.field], s = +k['mission.state']; return { ok: s === WIN || n >= g.count, [g.key]: n, health: +k['mission.health'] }; };

/* The pilot, sent to romdev as source (self-contained: it uses nothing from this module). Every look (EVERY frames) it
   reads hud.cues and acts on the look DELAY back; every 3 s of flight it reads the mission's state and goal, as the gate
   did between decisions, and stops on the goal reached, a win or a loss. Its own random numbers (the same generator and
   seed per mission as before), so its aim and its slips are the same run to run. */
function pilot(mission, limit, fly, g, EVERY, DELAY, WIN, LOST) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let climb = 0, seed = 0x9e3779b9 ^ mission, driftX = 0, driftY = 0, over = 0, overX = 0, overY = 0, lastMissile = -999, lastFlare = -999;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const seen = [], trace = [];
  let frames = 0, state = null, lastCue = null, out = null;
  const done = (k) => { const n = +k[g.field], s = +k['mission.state']; return { ok: s === WIN || n >= g.count, [g.key]: n, health: +k['mission.health'] }; };
  return (k) => {
    if (state === null) state = +k['mission.state'];
    if (frames > 0 && frames % 180 < EVERY) { /* the 3 s look at the mission, after the decision that brought it here */
      state = +k['mission.state'];
      const result = done(k);
      trace.push({ s: frames / 60, state, alt: +k['jet.altitude'], cue: lastCue.map((v) => +v.toFixed(3)), ...result });
      if (result.ok || state === WIN || state === LOST) return { stop: true, result: { frames, state, trace } };
    }
    if (frames >= limit) return { stop: true, result: { frames, state, trace } };
    const c = k['hud.cues'].map(Number);
    lastCue = c;
    seen.push(c);
    const [sx, sy, kind, cx, cy, locked, pullup, incoming] = seen.length > DELAY ? seen.shift() : seen[0];
    driftX = clamp(driftX + (rand() - 0.5) * 0.006, -0.03, 0.03);
    driftY = clamp(driftY + (rand() - 0.5) * 0.006, -0.03, 0.03);
    const ax = cx + driftX + (rand() - 0.5) * 0.012, ay = cy + driftY + (rand() - 0.5) * 0.012;
    const p = {};
    let lx = 0, ly = 0;
    if (fly) {
      if (pullup) climb = 3;                                /* PULL UP: climb while it shows (and a beat after) */
      if (climb > 0) { ly = -1; climb--; }                 /* wings level (lx 0) while it climbs */
      else if (kind === 3) lx = ax < 0.5 ? -1 : 1;          /* the objective is off screen: bank round to its marker */
      else if (kind) { lx = clamp((ax - sx) / 0.10, -1, 1); ly = clamp((ay - sy) / 0.10, -1, 1); }
      if (over > 0) { lx = overX; ly = overY; over--; }     /* a stick held a beat too long */
      else if (Math.abs(lx) > 0.6 && rand() < 0.06) { over = 2; overX = lx; overY = ly; }
      if (Math.abs(lx) < 0.08) lx = 0;
      if (Math.abs(ly) < 0.08) ly = 0;
      if (lx || ly) p.axes = { lx, ly };
    }
    if ((kind === 1 || kind === 2) && Math.abs(ax - sx) < 0.03 && Math.abs(ay - sy) < 0.045) p.south = true; /* sight on it: guns */
    if (locked && frames - lastMissile > 70) { p.west = true; lastMissile = frames; }                        /* LOCK: missile */
    if (incoming && frames - lastFlare > 90 && rand() < 0.7) { p.select = true; lastFlare = frames; }            /* MISSILE INBOUND: flares, most times */
    frames += EVERY;
    return { ports: [p], hold: EVERY };
  };
}

async function sortie(backend, mission, seconds, g, fly, cmds = [], tag = '') {
  await rd.load(CART, backend);
  for (const c of cmds) await rd.tool('wasm', { op: 'command', text: c });
  await rd.step(120);
  /* the title's grid: back to the first tile, then right and down to the mission (one input schedule), then A */
  const nav = [];
  for (let k = 0; k < 4; k++) nav.push([{ up: true }, 4], [{}, 6], [{ left: true }, 4], [{}, 6]);
  for (let k = 0; k < mission % 4; k++) nav.push([{ right: true }, 4], [{}, 6]);
  if (mission >= 4) nav.push([{ down: true }, 4], [{}, 6]);
  const picked = +(await rd.tool('input', { op: 'sequence', steps: nav.map(([p, frames]) => ({ input: { ports: [p] }, frames })), fields: ['mission.level'] })).fields['mission.level'];
  const started = +(await rd.tool('input', { op: 'sequence', steps: [{ input: { ports: [{ south: true }] }, frames: 4 }, { input: { ports: [{}] }, frames: 30 }], fields: ['mission.state'] })).fields['mission.state'];
  /* the sortie, one request; the pad is left as the pilot held it for the picture's frame, as before */
  const limit = seconds * 60;
  const p = await rd.policy(pilot, { fields: ['hud.cues', 'mission.state', g.field, 'mission.health', 'jet.altitude'], every: EVERY, maxFrames: limit + EVERY, release: false }, mission, limit, fly, g, EVERY, DELAY, WIN, LOST);
  const { frames, state, trace } = p.result;
  const name = `${backend}-m${mission}-${fly ? 'newcomer' : 'control'}${tag}`;
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(trace));
  await rd.shot(join(OUT, `${name}.png`));
  const end = await rd.tool('input', { op: 'sequence', steps: [{ input: { ports: [{}] }, frames: 0 }], fields: ['mission.state', g.field, 'mission.health'] });
  const r = { picked, started, state, seconds: frames / 60, ...goal(g, end.fields) };
  await rd.tool('host', { op: 'shutdown' });
  return r;
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (ONLY !== 'scramble') {
    const n = await sortie(backend, 0, 420, GOALS.fair, true);
    check('Country Fair: the d-pad and A start it', n.picked === 0 && n.started === PLAY, `mission ${n.picked}, state ${n.started}`);
    check('Country Fair: a newcomer with human aim clears all twelve balloons', n.ok, `${n.balloons} balloons, state ${n.state}, ${n.seconds.toFixed(0)} s, health ${n.health}`);
    const c = await sortie(backend, 0, 150, GOALS.fair, false);
    check('Country Fair control: the stick never moved, the fair is not cleared', !c.ok && c.balloons < n.balloons, `${c.balloons} balloons in ${c.seconds.toFixed(0)} s`);
    const o = await sortie(backend, 0, 420, GOALS.fair, true, ['sw ram_crash 1', 'sw late_pull_up 1'], '-old');
    check('Country Fair control: under the old rules the same newcomer does not finish', !o.ok, `${o.balloons} balloons, state ${o.state}, ${o.seconds.toFixed(0)} s`);
  }
  if (ONLY !== 'fair') {
    const n = await sortie(backend, 3, 420, GOALS.scramble, true);
    check('Coastal Scramble: the d-pad and A start it', n.picked === 3 && n.started === PLAY, `mission ${n.picked}, state ${n.started}`);
    check('Coastal Scramble: a newcomer with human aim downs the bandits and clears the scramble', n.kills >= 1 && n.ok, `${n.kills} bandits down in ${n.seconds.toFixed(0)} s, health ${n.health}, state ${n.state}`);
    const c = await sortie(backend, 3, 240, GOALS.scramble, false);
    check('Coastal Scramble control: the stick never moved, the scramble is not cleared', !c.ok, `${c.kills} bandits down in ${c.seconds.toFixed(0)} s, state ${c.state}`);
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
