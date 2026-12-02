// arenafps on the cart through romdev, GL and WebGPU, by the pad: in co-op waves a second seat that joined and is never
// played does not drain the shared lives or grow the waves. From the title player 1 and a second pad join, player 1
// picks CO-OP WAVES on the setup screen and fires to start, then turns and fires for 90 s; the second pad is never
// touched again. The bots find the idle fighter and down it; it must stay down showing "press any button to come back
// in" (coop.away_skips), spend no shared life, and the waves are sized for one person (coop.present 1).
// Control: sw idle_lives 1 (the idle seat comes back on shared lives and counts toward the waves, as it once did) must
// spend lives on it in the same frames.
//   node tests/arenafps-idle-seat.mjs [--gl] [--webgpu] [--cart <path>]
// It plays inside romdev as one input({op:'policy'}) call a run (from the setup screen's fire to the end), so a run is a
// handful of requests, not one a field a look.
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.ARENA_SESSION || 'arenafps-idle-seat', OUT = join(ROOT, 'out/arenafps-idle-seat');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/arenafps.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
const rd = romdev({ session: SESSION, agent: 'arenafps-idle-seat', timeoutMs: 3600 * 1000 });
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const PLAY = 60 * 90;
const FIELDS = ['game.state', 'game.players', 'game.ticks', 'match.lives', 'match.wave', 'coop.present', 'coop.away_skips', 'fighters.deaths', 'fighters.alive'];

// ── player 1 from the setup screen's fire to the end ──
// Sent to romdev as source and run in its sandbox at every look, so it is self-contained. Both pads are always sent,
// so the second stays connected (a pad that goes away frees its seat). Fire until the match starts (at most eight
// presses, a look before each); then every 30 frames, while the match runs and for PLAY frames at most, the match as
// it stands is read and player 1 turns and fires for 20 frames and moves for 10 (a shot one frame on, the first time
// the idle fighter is held back); at the end the match as it stood, and a shot one frame on.
function player(PLAY) {
  const both = (p0 = {}) => [p0, {}];
  const shots = [];
  let phase = 'setup', presses = 0, f = 0, shot = false, r = null, state = 0, lives0 = 0, players = 0;
  /* the match as it stands; one that ends (overrun) is read as it stood last, before a press could start the next */
  const snap = (fl) => ({ ticks: fl['game.ticks'], state, players, lives0, lives: fl['match.lives'], wave: fl['match.wave'], present: fl['coop.present'],
    skips: fl['coop.away_skips'], d1: fl['fighters.deaths'][0], d2: fl['fighters.deaths'][1], alive2: fl['fighters.alive'][1] });
  const out = (o) => ({ ...o, result: { r, shots } });
  /* the top of a turn of the loop: player 1 turns and fires; the second pad stays still */
  const look = (fl) => {
    if (f < PLAY && fl['game.state'] === 1) { r = snap(fl); phase = 'move'; return out({ ports: both({ r: true, axes: { rx: 0.35, rt: 1 } }), hold: 20 }); }
    if (!r || fl['game.state'] === 1) r = snap(fl);
    phase = 'end';
    return out({ ports: both(), hold: 1 });
  };
  return (fl) => {
    switch (phase) {
      case 'setup':
        if (presses < 8 && fl['game.state'] !== 1) { presses++; phase = 'setup-up'; return out({ ports: both({ r: true }), hold: 4 }); }
        state = fl['game.state'], players = fl['game.players'], lives0 = fl['match.lives'];
        return look(fl);
      case 'setup-up': phase = 'setup'; return out({ ports: both(), hold: 20 });
      case 'move': phase = 'moved'; return out({ ports: both({ axes: { lx: 0.5 } }), hold: 10 });
      case 'moved':
        f += 30;
        if (!shot && r.skips > 0) { shot = true; phase = 'away'; return out({ hold: 1 }); }
        return look(fl);
      case 'away': shots.push('away'); return { ...look(fl), shot: true };
      case 'end': shots.push('end'); return { ...out({ ports: both() }), shot: true, stop: true };
    }
    throw new Error(`no phase ${phase}`);
  };
}

async function run(backend, tag, pre) {
  await rd.load(CART, backend);
  await rd.step(120);
  if (pre) await rd.cmd(pre);
  /* the title: Play; the join screen: P1; a second pad joins, and is never touched again; the setup screen, on START;
     down wraps to the arena row, down again the mode row, right twice: CO-OP WAVES */
  const press = (port, b, after = 12) => { const a = [{}, {}]; a[port] = { [b]: true }; return [[a[0], 4, a[1]], [{}, after]]; };
  const s = await rd.seq([...press(0, 'south', 12 + 20), ...press(0, 'south'), ...press(1, 'south'), ...press(0, 'start', 12 + 40),
    ...press(0, 'down'), ...press(0, 'down'), ...press(0, 'right'), ...press(0, 'right')], { fields: ['game.mode'] });
  const mode = +s.fields['game.mode'];
  const prefix = `${backend}-${tag}`;
  const p = await rd.policy(player, { fields: FIELDS, every: 30, maxFrames: PLAY + 2000, timeoutMs: 1000, shots: { dir: OUT, prefix } }, PLAY);
  const res = p.result;
  if (!res?.r || p.stopped?.reason !== 'script') { console.error(`${prefix}: the run stopped on ${JSON.stringify(p.stopped)}`); await rd.bye(3); }
  /* the policy's shots under the names the gate always gave them */
  (p.shots || []).forEach((sh, i) => renameSync(sh.path, join(OUT, res.shots[i] === 'away' ? `${prefix}-away.png` : `${prefix}.png`)));
  const r = { ...res.r, mode };
  r.spent = r.lives0 - r.lives;
  r.p2back = r.d2 === 0 ? 0 : r.d2 - (r.alive2 ? 0 : 1); /* the times the idle fighter came back */
  return r;
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const a = await run(backend, 'idle-seat');
  console.log(`    ${JSON.stringify(a)}`);
  check('co-op with a second seat nobody plays', a.state === 1 && a.mode === 2 && a.players === 2 && a.wave >= 1, `state ${a.state}, mode ${a.mode}, ${a.players} seats, wave ${a.wave}`);
  check('the bots downed the idle fighter and it stays down', a.d2 >= 1 && a.alive2 === 0 && a.skips >= 1, `its deaths ${a.d2}, alive ${a.alive2}, respawns held back ${a.skips}`);
  check('no shared life spent on the idle seat', a.p2back === 0 && a.spent <= a.d1, `lives ${a.lives0} -> ${a.lives} (player 1 died ${a.d1} times), the idle fighter came back ${a.p2back} times`);
  check('the waves are sized for the one person playing', a.present === 1, `coop.present ${a.present}`);
  const c = await run(backend, 'control', 'sw idle_lives 1');
  console.log(`    ${JSON.stringify(c)}`);
  check('control: sw idle_lives 1, the idle seat spends shared lives and grows the waves', c.state === 1 && c.players === 2 && c.p2back >= 1 && c.present === 2 && c.skips === 0, `the idle fighter came back ${c.p2back} times, coop.present ${c.present}, held back ${c.skips}`);
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
