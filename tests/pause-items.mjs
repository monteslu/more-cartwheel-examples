// The games' own items in the shell's pause menu (cartwheel/shell.h pause_items), on the cart through romdev, GL and
// WebGPU, by the pad alone: Start pauses, the d-pad moves down to the item, the south button takes it.
//   hordeshooter: "Restart run" (the row under Resume) puts the run back to its start: the run's kills go back to 0 (at
//     most 2 by the time the menu has closed, rounds still in flight) and play goes on (game.restarts counts it). Control, which must fail: sw no_restart 1 (the item does
//     nothing), the run keeps its kills.
//   partypack: in Free Play, "Play it again" (the row under Resume) opens the same mini-game's card again; "Pick another
//     game" (the row under it) goes back to the list. In a tournament, "Leave the tournament" goes back to the menu.
//     Control, which must fail: sw no_pause_items 1 (the shell's own three rows: the row under Resume is Settings),
//     play stays where it was.
//   node tests/pause-items.mjs <hordeshooter|partypack> [--gl] [--webgpu] [--cart <path>]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAME = process.argv[2];
if (!['hordeshooter', 'partypack'].includes(GAME)) { console.error('usage: node tests/pause-items.mjs <hordeshooter|partypack> [--gl] [--webgpu] [--cart <path>]'); process.exit(2); }
const OUT = join(ROOT, `out/pause-items-${GAME}`);
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, `build/cart-wgpu/carts/${GAME}.wasc`)));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
const rd = romdev({ session: `pause-items-${GAME}-${process.pid}`, agent: 'pause-items' });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => rd.bye(130));
for (const ev of ['unhandledRejection', 'uncaughtException']) process.on(ev, (e) => { console.error(e); rd.bye(3); });
/* ranges, not loops: a press is 4 frames held and 8 let go, every run of presses and waits is one input schedule whose
   fields are read after its last frame, and a wait for a state is one step that stops on it */
const P = (b) => [[{ [b]: true }, 4], [{}, 8]];
const W = (frames) => [[{}, frames]];
const H = (frames, p0) => [[p0, frames], [{}, 1]]; /* a stretch of play, then let go for a frame */
const num = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, +v]));
const seq = async (steps, fields) => num((await rd.seq(steps, fields ? { fields } : {})).fields);
/* a wait of up to `max` frames for game.state to be `want`, looked at every 30 frames (no frames when it already is) */
const until = async (state, want, max) => {
  if (state === want) return state;
  return +(await rd.step(max, { fields: ['game.state'], stopWhen: { field: 'game.state', equals: want, every: 30 } })).fields['game.state'];
};
const shot = (name) => rd.shot(join(OUT, name));
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const SHELL_PLAY = 3;

async function load(backend, pre) {
  await rd.load(CART, backend);
  await rd.step(60);
  if (pre) await rd.cmd(pre);
  await seq([...P('south'), ...W(20), /* the title: Play */
    ...P('south'),                    /* the join screen: P1 takes a seat */
    ...P('start'), ...W(40)]);        /* play */
}
/* Start, then `downs` presses of down, then south: the pause menu's row that many under Resume; `fields` read after */
async function pauseRow(tag, downs, fields) {
  const steps = [...P('start'), ...W(20)];
  for (let i = 0; i < downs; i++) steps.push(...P('down'));
  await seq(steps);
  await shot(`${tag}-menu.png`);
  return seq([...P('south'), ...W(30)], fields);
}

async function horde(backend, tag, pre) {
  await load(backend, pre);
  const kills = (await seq([...H(60 * 20, { south: true, axes: { rx: 1, ry: 0.3 } }), /* shooting about for 20 s */
    ...H(60 * 10, { south: true, axes: { rx: -1, ry: -0.3 } })], ['game.kills']))['game.kills'];
  const a = await pauseRow(`${backend}-${tag}`, 1, ['game.kills', 'game.restarts', 'shell.screen']);
  const r = { kills, after: a['game.kills'], restarts: a['game.restarts'], screen: a['shell.screen'] };
  r.playing = (await seq(H(120, { up: true, south: true }), ['game.ticks']))['game.ticks'];
  await shot(`${backend}-${tag}-after.png`);
  return r;
}

const S_PICK = 1, S_INTRO = 4, S_PLAY = 6, S_MENU = 0;
const AFTER = ['game.state', 'game.mg', 'game.pause_picks', 'shell.screen'];
async function party(backend, tag, pre, row) {
  await load(backend, pre);
  const pick = (await seq([...P('down'), ...P('south'), ...W(30)], ['game.state']))['game.state']; /* the hub: Free Play, the list */
  const s = (await seq([...P('south'), ...W(40), /* the first game in the list: its card */
    ...P('south')], ['game.state']))['game.state']; /* ready */
  await until(s, S_PLAY, 60 * 12);
  const b = await seq(H(120, { right: true, south: true }), ['game.state', 'game.mg']);
  const a = await pauseRow(`${backend}-${tag}`, row, AFTER);
  return { pick, before: b['game.state'], cur: b['game.mg'], state: a['game.state'], after: a['game.mg'], picks: a['game.pause_picks'], screen: a['shell.screen'] };
}

async function tournament(backend, tag, pre) {
  await load(backend, pre);
  let s = (await seq(P('south'), ['game.state']))['game.state']; /* the hub: the highlighted Party Tournament */
  await until(s, 3, 120);
  s = (await seq([...W(160), ...P('south')], ['game.state']))['game.state']; /* the board's next, once the tokens have moved */
  await until(s, S_INTRO, 240);
  s = (await seq([...W(40), ...P('south')], ['game.state']))['game.state']; /* the card's ready */
  await until(s, S_PLAY, 60 * 12);
  const before = (await seq(H(120, { right: true, south: true }), ['game.state']))['game.state'];
  const a = await pauseRow(`${backend}-${tag}`, 1, AFTER);
  return { before, state: a['game.state'], picks: a['game.pause_picks'], screen: a['shell.screen'] };
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  if (GAME === 'hordeshooter') {
    const a = await horde(backend, 'restart');
    check('Restart run: the run starts over and plays on', a.kills >= 10 && a.after <= 2 && a.restarts === 1 && a.screen === SHELL_PLAY,
      `kills ${a.kills} before, ${a.after} after, game.restarts ${a.restarts}, shell.screen ${a.screen}`);
    const c = await horde(backend, 'restart-control', 'sw no_restart 1');
    check('control: sw no_restart 1, the run keeps its kills', !(c.kills >= 10 && c.after <= 2 && c.restarts === 1),
      `kills ${c.kills} before, ${c.after} after, game.restarts ${c.restarts}`);
  } else {
    const a = await party(backend, 'again', null, 1);
    check('Free Play, Play it again: the same game\'s card opens again', a.pick === S_PICK && a.before === S_PLAY && a.state === S_INTRO && a.after === a.cur && a.picks === 1 && a.screen === SHELL_PLAY,
      `list ${a.pick}, playing ${a.before}, after: state ${a.state}, game ${a.after} (was ${a.cur}), picks ${a.picks}, shell.screen ${a.screen}`);
    const b = await party(backend, 'another', null, 2);
    check('Free Play, Pick another game: back to the list', b.before === S_PLAY && b.state === S_PICK && b.picks === 1 && b.screen === SHELL_PLAY,
      `playing ${b.before}, after: state ${b.state}, picks ${b.picks}, shell.screen ${b.screen}`);
    const t = await tournament(backend, 'leave');
    check('Tournament, Leave the tournament: back to the menu', t.before === S_PLAY && t.state === S_MENU && t.picks === 1 && t.screen === SHELL_PLAY,
      `playing ${t.before}, after: state ${t.state}, picks ${t.picks}, shell.screen ${t.screen}`);
    const c = await party(backend, 'control', 'sw no_pause_items 1', 1);
    check('control: sw no_pause_items 1, the row under Resume is not the game\'s', !(c.state === S_INTRO && c.picks === 1),
      `after: state ${c.state}, picks ${c.picks}, shell.screen ${c.screen}`);
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
