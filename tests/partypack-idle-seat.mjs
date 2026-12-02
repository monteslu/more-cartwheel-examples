// partypack on the cart through romdev, GL and WebGPU, by the pad: from the title the first round of a Party
// Tournament is played to its results and the board of round 2, by the on-screen cues only (the south button joins,
// Start plays, the highlighted Party Tournament, the board's next, the instructions card's "ready"), alone and with a
// second seat that joined and was never played. A seat nobody plays holds nobody on the card: once a person is
// ready, the seats still out see how long the card waits for them ("ready" and the seconds left) and the round
// starts with everyone after 10 s.
// The board of round 2 opens on its shop: once the person has picked, the seat still out gets 10 s, then everyone moves.
// A fork: with P1's token put on a fork (sw place 0 8) during round 1, the round-2 shop shows the route ({ui_up|ui_down});
// the person presses down for the shortcut, picks, and the token crosses the bridge (game.cut 8, past cell 11).
// Controls: sw no_forks 1 (no forks: the route row never shows and the walk goes the long way);
// sw ready_forever 1 (the card waits for every person, as it once did) must keep the round from starting;
// sw shop_forever 1 (the shop waits for every person) must keep the board from moving.
// In ranges: the menus are input schedules, each wait is one step that stops on the state it waits for (looked at
// every 30 frames, as before), and the round is one input({op:'policy'}) call (a second of play a look).
//   node tests/partypack-idle-seat.mjs [--gl] [--webgpu] [--cart <path>]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = process.env.PARTYPACK_SESSION || 'partypack-idle-seat', OUT = join(ROOT, 'out/partypack-idle-seat');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/partypack.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
// every exit tears this session's romdev host down, a failed run too: a host left loaded holds the server's memory
const rd = romdev({ session: SESSION, agent: process.env.ROMDEV_AGENT || 'partypack-idle-seat' });
/* a press on a port: held 4 frames, let go 8 */
const P = (port, b) => { const a = [{}, {}]; a[port] = { [b]: true }; return [[a[0], 4, a[1]], [{}, 8]]; };
const shot = (name) => rd.shot(join(OUT, name));
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const S_BOARD = 3, S_INTRO = 4, S_COUNT = 5, S_PLAY = 6, S_RESULT = 8;
/* wait on a field looked at every 30 frames for up to `max` frames, from `now` (its value at the start): the value
 * found and the frames waited, as the old loop of a read and 30 frames (which, run out, kept the read before its last
 * 30 frames); `extra` fields come back from the end of the wait */
const until = async (now, field, test, max, extra = []) => {
  const cond = typeof test === 'number' ? { equals: test } : test;
  const hit = (s) => (cond.equals !== undefined ? s === cond.equals : s >= cond.atLeast);
  if (hit(now)) return { s: now, f: 0, fields: null };
  const fields = [field, ...extra];
  const w = await rd.step(max - 30, { fields, stopWhen: { field, every: 30, ...cond } });
  if (w.stopped) return { s: +w.fields[field], f: w.framesRun, fields: w.fields };
  const e = await rd.step(30, { fields });
  return { s: +w.fields[field], f: max, fields: e.fields };
};

/* the round, sent to romdev as source (self-contained): a second of play a look, as someone finding the controls:
 * a direction (right, down, left, up in turn) held half a second with south pressed every third second, then half a
 * second let go; it ends at the results or after `budget` frames */
function roundPlayer(budget, sResult) {
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let f = 0, half = false;
  return (k) => {
    if (half) { half = false; return { ports: [{}, {}], hold: 30, result: { f } }; }
    if (f >= budget || +k['game.state'] >= sResult) return { stop: true, result: { f } };
    const [x, y] = dirs[(f / 60) % 4];
    const p = { south: (f / 60) % 3 === 0, axes: { lx: x, ly: y } };
    f += 60; half = true;
    return { ports: [p, {}], hold: 30, result: { f } };
  };
}

// from the title: the seats join (P1, and P2 when idle), Start, Party Tournament, the board, ready on the card; P2
// never touches its pad. P1 runs about while the round plays (any direction, as someone finding the controls).
async function run(backend, tag, idle, pre, play = true, fork = false) {
  await rd.load(CART, backend);
  await rd.step(60);
  if (pre) await rd.cmd(pre);
  /* title: the south button goes to the join screen; the seats join; Start plays, the hub */
  const hub = await rd.seq([...P(0, 'south'), [{}, 20], ...P(0, 'south'), ...(idle ? P(1, 'south') : []), ...P(0, 'start'), [{}, 40]], { fields: ['game.humans', 'game.unlocked'] });
  const humans = +hub.fields['game.humans'];
  const unlocked = +hub.fields['game.unlocked'];     /* a fresh save: every mini-game open (party points unlock hats) */
  const pt = await rd.seq(P(0, 'south'), { fields: ['game.state'] });                     /* the highlighted Party Tournament */
  const board = await until(+pt.fields['game.state'], 'game.state', S_BOARD, 120);
  const nx = await rd.seq([[{}, 160], ...P(0, 'south')], { fields: ['game.state'] });     /* the board's next, once the tokens have moved */
  const intro = await until(+nx.fields['game.state'], 'game.state', S_INTRO, 240);
  const card = await rd.seq([[{}, 40], ...P(0, 'south'), [{}, 60]], { fields: ['game.ready_left'] }); /* the card's "ready" */
  const left = +card.fields['game.ready_left'];
  await shot(`${backend}-${tag}-card.png`);
  const go = await until(+(await rd.read('game.state')), 'game.state', { atLeast: S_COUNT }, 60 * 20);
  const r = { unlocked, humans, board: board.s === S_BOARD, intro: intro.s === S_INTRO, left, started: go.s >= S_COUNT, wait: 60 + go.f, results: false, round: 0 };
  if (!r.started || !play) return r;
  await until(go.s, 'game.state', S_PLAY, 400);
  if (fork) await rd.cmd('sw place 0 8'); /* P1 on the first fork before the board's rolls */
  const p = await rd.policy(roundPlayer, { fields: ['game.state'], every: 30, maxFrames: 60 * 120 }, 60 * 120, S_RESULT);
  const f = p.result?.f ?? 0;
  r.results = +p.fields['game.state'] === S_RESULT;
  await shot(`${backend}-${tag}-results.png`);
  const nx2 = await rd.seq([[{}, 80], ...P(0, 'south')], { fields: ['game.state', 'game.round'] }); /* the results' next */
  const b2 = await until(+nx2.fields['game.state'], 'game.state', S_BOARD, 300, ['game.round']);
  r.round = b2.s === S_BOARD ? +(b2.fields ?? nx2.fields)['game.round'] : -1;
  r.playFrames = f;
  /* the board's shop: the seat's roll and its pick over its chip, "pick" under it; P1 picks (south), the idle seat never does */
  const sh = await rd.step(60, { fields: ['game.phase', 'game.fork'] });
  r.shop = +sh.fields['game.phase'] === 0;
  r.fork = sh.fields['game.fork'][0];
  if (fork) r.route = (await rd.seq(P(0, 'down'), { fields: ['game.route'] })).fields['game.route'][0];
  await shot(`${backend}-${tag}-shop.png`);
  const SHOP = ['game.phase', 'game.cut', 'game.points'];
  const pick = await rd.seq(P(0, 'south'), { fields: SHOP });
  const sw = await until(+pick.fields['game.phase'] === 0 ? 0 : 1, 'game.phase', { atLeast: 1 }, 60 * 14, SHOP);
  const end = sw.fields ?? pick.fields;
  r.shopMoved = +end['game.phase'] === 1;
  r.shopWait = sw.f;
  r.cut = end['game.cut'][0];
  r.cell = end['game.points'][0];
  if (fork) await rd.step(110);
  await shot(`${backend}-${tag}-moved.png`);
  return r;
}

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const one = await run(backend, 'alone', false);
  check('a fresh save has all eleven mini-games open', one.unlocked === 0x7ff, `game.unlocked ${one.unlocked.toString(16)}`);
  const locks = await run(backend, 'locks-control', false, 'sw old_locks 1', false);
  check('control: sw old_locks 1, a fresh save has only six open', locks.unlocked !== 0x7ff, `game.unlocked ${locks.unlocked.toString(16)}`);
  check('one seat: the card starts the round at once', one.humans === 1 && one.intro && one.started && one.wait <= 90, `${one.humans} person, started ${one.started} after ${one.wait} frames`);
  check('one seat: round 1 played to the results and the board of round 2', one.results && one.round === 1, `results ${one.results}, board round ${one.round} (played ${one.playFrames} frames)`);
  const two = await run(backend, 'idle-seat', true);
  check('a second seat nobody plays: the card shows how long it waits', two.humans === 2 && two.left >= 8 && two.left <= 10, `${two.humans} people, ${two.left} s shown under the seat still out`);
  check('a second seat nobody plays: the round starts within 10 s of the first ready', two.started && two.wait > 60 * 8 && two.wait <= 60 * 10 + 30, `started ${two.started} after ${two.wait} frames`);
  check('a second seat nobody plays: round 1 played to the results and the board of round 2', two.results && two.round === 1, `results ${two.results}, board round ${two.round} (played ${two.playFrames} frames)`);
  check('one seat: the shop opens and moves on as soon as the person picks', one.shop && one.shopMoved && one.shopWait <= 30, `shop ${one.shop}, moved ${one.shopMoved} after ${one.shopWait} frames`);
  check('a second seat nobody plays: the shop moves on within 10 s of the first pick', two.shop && two.shopMoved && two.shopWait > 60 * 8 && two.shopWait <= 60 * 10 + 30, `shop ${two.shop}, moved ${two.shopMoved} after ${two.shopWait} frames`);
  const ctl2 = await run(backend, 'shop-control', true, 'sw shop_forever 1');
  check('control: sw shop_forever 1, the idle seat holds the shop', ctl2.shop && !ctl2.shopMoved, `shop ${ctl2.shop}, moved ${ctl2.shopMoved} in ${ctl2.shopWait} frames`);
  const fk = await run(backend, 'fork', false, null, true, true);
  check('a fork: the shop shows the route, down picks the shortcut, the token crosses the bridge', fk.fork === 8 && fk.route === 1 && fk.cut === 8 && fk.cell >= 11, `fork ${fk.fork}, route ${fk.route}, cut ${fk.cut}, cell ${fk.cell}`);
  const fkc = await run(backend, 'fork-control', false, 'sw no_forks 1', true, true);
  check('control: sw no_forks 1, no route to pick and the walk goes the long way', !(fkc.fork === 8 && fkc.cut === 8), `fork ${fkc.fork}, route ${fkc.route}, cut ${fkc.cut}, cell ${fkc.cell}`);
  const ctl = await run(backend, 'control', true, 'sw ready_forever 1', false);
  check('control: sw ready_forever 1, the idle seat holds the card', ctl.humans === 2 && ctl.intro && !ctl.started && ctl.left === 0, `${ctl.humans} people, started ${ctl.started} in ${ctl.wait} frames, ${ctl.left} s shown`);
}
console.log(fail ? `${fail} FAILED` : 'all ok');
await rd.bye(fail ? 1 : 0);
