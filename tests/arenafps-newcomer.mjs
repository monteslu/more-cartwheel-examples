// arenafps on the cart through romdev, GL and WebGPU, by the pad: a newcomer goes from power-on to the end of a first match
// and back to the setup for the next one, by what the screen shows. From the title the player presses what each screen
// asks (Play, join, the setup panel's start), keeps the defaults (Foundry deathmatch with bots), and in the match acts only
// on cues: an enemy in view (the perception field ptest: on screen and in clear sight) is turned to and fired on; a hit
// from out of view turns the player toward the red bar on the ring round the crosshair (ptest 19/20, read from what the HUD
// draws); otherwise the player walks ahead and turns away when the view stops moving (a wall). No route, no map. A pause
// and a resume on the way. When the results show, the player waits for their continue prompt (cue.over, set as it is
// drawn) and presses it. Passes when the match ended, player 1 scored, turned to the bar at least once, and the setup came
// back by the prompt.
// The player is a person, not a bot: a reaction time before turning to a newly seen enemy (two looks, about a third of a
// second), an aim that settles on a point off the body by a seeded error that grows with distance and is drawn again
// for each new target and now and then while tracking, a wobble on the stick, a trigger pulled only when that (wrong)
// point is near the crosshair, and a fifth of the looks lost to hesitation. With that error it must still frag at least
// three times in the match: a game a newcomer cannot hit anything in fails here, however well it plays under a perfect aim.
// It plays inside romdev as one input({op:'policy'}) call a run: from the setup panel's start to the screen after the
// results, romdev reads the fields at every decision (every 12 frames in the match) and runs the player below in its
// sandbox, so a run is a handful of requests, not two a decision.
// Control: sw cues 0 (no damage bar or edges, no continue prompt on the results) must leave the same player on the results
// screen with nothing to press.
//   node tests/arenafps-newcomer.mjs [--gl] [--webgpu] [--cart <path>] [--max-secs 600] [--no-control | --control-only]
// (a match is about 25 minutes of romdev time: one run per GPU job fits its hour)
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.ARENA_SESSION || 'arenafps-newcomer', OUT = join(ROOT, 'out/arenafps-newcomer');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/arenafps.wasc')));
const MAX = 60 * +arg('--max-secs', 600);
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const rd = romdev({ session: SESSION, agent: process.env.ROMDEV_AGENT || 'arenafps-newcomer', timeoutMs: 3 * 3600 * 1000 });
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const FIELDS = ['ptest', 'game.state', 'game.ticks', 'cue.over', 'fighters.score', 'fighters.deaths'];

// ── the newcomer ──
// Sent to romdev as source (input({op:'policy'}) runs it in a sandbox at every look), so it is self-contained:
// everything it uses is inside it. It returns the policy: a look's fields in, the pad and the frames to hold it out.
// From the setup panel: fire until the match starts (at most six presses, a look before each), the match (a decision
// every EVERY frames, MAX frames of play at most, a pause and resume after 40 s), then the results (30 frames, a shot,
// the continue prompt looked for every 30 frames for 12 s and pressed, the state read 20 frames on, a shot).
function newcomer(MAX, EVERY) {
  const PT_HEAD = 32;
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  /* the person's error (seeded, so a run is repeatable): mulberry32 and a normal from two uniforms */
  let seed = 0x5eed1;
  const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const r = { turned: 0, fired: 0, stuck_turns: 0, paused: 0, resumed: 0, started: false, ended: -1, prompt: 0, back: false, shots: [] };
  let phase = 'setup', presses = 0, f = 0, last = null, still = 0, turn = 0, pauseDone = false, w = 0;
  let tgt = -1, seen = 0, offY = 0, offP = 0;
  const hold = (p0, frames, extra = {}) => ({ ports: [p0], hold: frames, result: r, ...extra });
  /* one decision of the match, from the perception field p */
  const decide = (p) => {
    const alive = p[1] > 0.5, pos = [p[4], p[6]];
    const input = { axes: {} };
    if (alive) {
      /* the nearest enemy on screen */
      let best = -1, bd = 1e9;
      for (let i = 1; i < 8; i++) { const s = p.slice(PT_HEAD + i * 4, PT_HEAD + i * 4 + 4); if (s[0] > 0.5 && s[3] < bd) bd = s[3], best = i; }
      if (best !== tgt) { tgt = best, seen = 0; }
      if (best > 0) seen++;
      if (best > 0 && (seen === 1 || rand() < 0.08)) { /* a new target, or a fresh misjudgement while tracking: an aim point off the body */
        const k = 0.035 + Math.min(bd, 40) * 0.0016;
        offY = gauss() * k, offP = gauss() * k * 0.7;
      }
      if (best > 0 && seen >= 2 && rand() > 0.2) { /* after the reaction time; a fifth of the looks lost to hesitation */
        const s = p.slice(PT_HEAD + best * 4, PT_HEAD + best * 4 + 4), yawErr = s[1] + offY, pitchErr = s[2] + offP;
        /* yaw grows to the left (yaw 0 faces -Z): the right stick turns right for a target on the right (negative error) */
        input.axes.rx = Math.max(-1, Math.min(1, -yawErr * 2.2 + gauss() * 0.15));
        input.axes.ry = Math.max(-1, Math.min(1, -pitchErr * 2.2 + gauss() * 0.1));
        if (Math.abs(yawErr) < 0.12 && Math.abs(pitchErr) < 0.15) { input.axes.rt = 1; input.r = true; r.fired++; }
        input.axes.ly = bd > 12 ? -0.6 : 0;
      } else if (best > 0) {
        /* still reacting: the hands keep doing what they did */
      } else if (p[19] > 0.2) { /* hit from somewhere: turn toward the bar on the ring */
        const a = wrap(p[20]);
        input.axes.rx = Math.max(-1, Math.min(1, -a * 2.0));
        r.turned++;
      } else {
        /* walk ahead; a view that stops moving is a wall: turn away for a moment */
        if (last && Math.hypot(pos[0] - last[0], pos[1] - last[1]) < 0.4) still++; else still = 0;
        if (still >= 2 && turn <= 0) { turn = 4; r.stuck_turns++; }
        input.axes.ly = -1;
        if (turn > 0) { input.axes.rx = 0.9; turn--; }
        input.axes.ry = Math.max(-1, Math.min(1, p[3] * 2)); /* back to level */
      }
      last = pos;
    }
    f += EVERY;
    return hold(input, EVERY, f % 1800 < EVERY ? { log: `${f / 60}s frags ${p[11]} deaths ${p[18]} turned ${r.turned}` } : {});
  };
  /* the match is over (or out of time): the score as it stands, then 30 frames on to the results */
  const over = (fl) => { r.frags = fl['fighters.score'][0], r.deaths = fl['fighters.deaths'][0]; phase = 'results0'; return hold({}, 30); };
  return (fl) => {
    const p = fl.ptest;
    switch (phase) {
      case 'setup': /* the setup panel: its prompt says fire or Start to begin */
        if (presses < 6 && fl['game.state'] !== 1) { presses++; phase = 'setup-up'; return hold({ r: true, axes: { rt: 1 } }, 4); }
        r.started = fl['game.state'] === 1; phase = 'play';
        return play(fl);
      case 'setup-up': phase = 'setup'; return hold({}, 20);
      case 'play': return play(fl);
      /* a pause and back: Start, the pause menu (a shot of it), back out of it */
      case 'pause1': phase = 'pause2'; return hold({}, 14 + 20);
      case 'pause2': r.paused = fl['game.ticks']; phase = 'pause3'; return hold({}, 1);
      case 'pause3': r.shots.push('pause'); phase = 'pause4'; return hold({ east: true }, 4, { shot: true });
      case 'pause4': phase = 'pause5'; return hold({}, 14 + 30);
      case 'pause5': r.resumed = fl['game.ticks'] > r.paused ? 1 : 0; pauseDone = true; phase = 'play'; return decide(p);
      case 'results0': phase = 'results1'; return hold({}, 1);
      case 'results1': r.shots.push('results'); phase = 'prompt'; return { ...prompt(fl), shot: true };
      case 'prompt': return prompt(fl);
      case 'pressed': phase = 'back'; return hold({}, 20);
      case 'back': return back(fl);
      case 'after': r.shots.push('after'); return { ports: [{}], result: r, shot: true, stop: true };
    }
    throw new Error(`no phase ${phase}`);
  };
  function play(fl) {
    if (f >= MAX) return over(fl);
    const p = fl.ptest; /* ptest[0] is the game state */
    if (p[0] !== 1) { r.ended = f; return over(fl); }
    if (!pauseDone && f > 60 * 40) { phase = 'pause1'; return hold({ start: true }, 4); }
    return decide(p);
  }
  /* the results: wait for their prompt, then press what it names; nothing else */
  function prompt(fl) {
    if (w >= 60 * 12) return back(fl);
    if (fl['cue.over']) { r.prompt = 1; phase = 'pressed'; return hold({ r: true, axes: { rt: 1 } }, 6); }
    w += 30;
    return hold({}, 30);
  }
  function back(fl) { r.back = fl['game.state'] === 0; phase = 'after'; return hold({}, 1); }
}

async function run(backend, tag, pre) {
  await rd.load(CART, backend);
  await rd.step(120);
  if (pre) await rd.cmd(pre);
  await rd.cmd('ptest on'); /* the perception field only: nothing drives the pad but this script */
  /* the title: Play; the join screen: join; on to the setup panel */
  const s = await rd.tool('input', { op: 'sequence', fields: ['game.state', 'game.mode', 'game.arena'],
    steps: [[{ south: true }, 4], [{}, 14 + 20], [{ south: true }, 4], [{}, 14], [{ start: true }, 4], [{}, 14 + 40]].map(([p0, frames]) => ({ input: { ports: [p0] }, frames })) });
  const one = (v) => +[].concat(v)[0];
  const head = { state0: one(s.fields['game.state']), mode: one(s.fields['game.mode']), arena: one(s.fields['game.arena']) };
  const prefix = `${backend}-${tag}`;
  const p = await rd.policy(newcomer, { fields: FIELDS, every: 12, maxFrames: MAX + 4000, timeoutMs: 1000, shots: { dir: OUT, prefix } }, MAX, 12);
  const r = p.result;
  if (!r || p.stopped?.reason !== 'script') { console.error(`${prefix}: the newcomer's run stopped on ${JSON.stringify(p.stopped)}`); await rd.bye(3); }
  for (const l of p.logs || []) console.log(`    ${backend} ${tag} ${l.log}`);
  /* the policy's shots under the names the gate always gave them */
  (p.shots || []).forEach((sh, i) => renameSync(sh.path, join(OUT, `${prefix}-${r.shots[i]}.png`)));
  delete r.shots;
  return { ...head, ...r };
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (!process.argv.includes('--control-only')) {
  const a = await run(backend, 'newcomer');
  console.log(`    ${JSON.stringify(a)}`);
  check('from the title to a match by the prompts', a.state0 === 0 && a.started, `setup reached (state ${a.state0}), match started ${a.started}`);
  check('pause and resume', a.paused > 0 && a.resumed === 1, `paused at tick ${a.paused}, resumed ${a.resumed}`);
  check('the first match played to its end', a.ended >= 0, `ended after ${(a.ended / 60).toFixed(0)} s of play`);
  check('the newcomer scored from what the screen showed, with a person\'s aim', a.frags >= 3 && a.fired > 0, `frags ${a.frags}, deaths ${a.deaths}, frames firing ${a.fired}`);
  check('the damage bar was followed', a.turned > 0, `${a.turned} turns toward the bar`);
  check('the results prompt led back to the setup', a.prompt === 1 && a.back, `prompt seen ${a.prompt}, back at the setup ${a.back}`);
  }
  if (process.argv.includes('--no-control')) continue;
  const c = await run(backend, 'control', 'sw cues 0');
  console.log(`    ${JSON.stringify(c)}`);
  check('control: sw cues 0 leaves the player on the results with nothing to follow', c.ended >= 0 && c.prompt === 0 && !c.back && c.turned === 0,
    `prompt seen ${c.prompt}, back ${c.back}, turns toward a bar ${c.turned}, frags ${c.frags}`);
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
