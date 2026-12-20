// Two players on one screen, on the cart through romdev, GL and WebGPU, by the pads alone: from power-on the first
// pad sets Players to 2 on the title menu (the row's own left / right) and starts the championship; the race draws two
// views side by side, each chased by its own camera with its own HUD, and each pad rides its own craft.
// The second seat idle-safe: a second pad that never presses anything does not hold the race up. After 6 s let go in
// a race the computer rides for it (its view says so, and its throttle takes it back); the first player finishes, the
// race closes, the podium and the results come up and the first pad goes on to the next day.
// Controls (must fail): sw p2_idle_cpu 0 leaves the idle seat on the grid; one player (Players 1) draws one view.
//   node tests/jetski-split.mjs [--gl] [--webgpu] [--cart <path>]
// romdev in ranges: each stretch of pad input is one sequence that reads its fields at its end (and stops on a state
// where it waits for one), shots taken in the same request; about 20 requests a backend.
import { ROMDEV_URL } from './lib/romdev-url.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/split');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/jetski.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') || arg('--gpu') === 'webgpu' ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const H = { 'Content-Type': 'application/json', 'x-romdev-session': process.env.JETSKI_SESSION || 'jetski-split', 'x-romdev-agent': 'jetski-split' };
let fail = 0, calls = 0;
const bye = async (code) => { try { await fetch(ROMDEV_URL + '/tool/host', { method: 'POST', headers: H, body: '{"op":"shutdown"}', signal: AbortSignal.timeout(30000) }); } catch {} console.log(`romdev calls: ${calls + 1}`); process.exit(code); };
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => bye(130));
const tool = async (name, args) => {
  calls++;
  const r = await fetch(`${ROMDEV_URL}/tool/${name}`, { method: 'POST', headers: H, body: JSON.stringify(args) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok || j?.error) { console.error(`romdev ${name}: ${t.slice(0, 400)}`); await bye(3); }
  return j;
};
const cmds = (...texts) => tool('wasm', { op: 'command', texts });
const numify = (f) => { const o = {}; for (const [k, v] of Object.entries(f || {})) o[k] = Array.isArray(v) ? v.map(Number) : +v; return o; };
/* a run of pad steps ([[frames, p0, p1], ...]) as one request, the fields read at its end (and a shot, a stop) */
const seq = async (steps, fields = [], extra = {}) => {
  const r = await tool('input', { op: 'sequence', steps: steps.map(([frames, p0 = {}, p1 = {}]) => ({ input: { ports: [p0, p1] }, frames })), ...(fields.length ? { fields } : {}), ...extra });
  return numify(r.fields);
};
/* a tap on one pad (port 0 or 1), then everything let go: as steps */
const tap = (button, port = 0, rest = 6) => { const p = [{}, {}]; p[port] = { [button]: true }; return [[3, p[0], p[1]], [rest]]; };
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const f1 = (v) => (+v).toFixed(1);
const P_MAIN = 1, P_RESULTS = 6, P_FORECAST = 7, P_PODIUM = 8, GRID = 1, ON = 2, DONE = 3;

for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const l = await tool('loadMedia', { platform: 'wasmcart', isolatedSave: true, path: CART, gpuPower: 'low-power', ...(backend === 'gl' ? { wgpu: false } : {}) });
  if (!l.loaded) { console.error(JSON.stringify(l).slice(0, 300)); await bye(3); }
  await tool('frame', { op: 'step', frames: 3720 }); /* the load and its warm-up, as the old loop ran (cw.loading is an array: its wait for 0 always ran out) */
  await cmds('course 0', 'mode 0', 'sw players 1', 'no_dq 1');
  const title = numify((await tool('frame', { op: 'step', frames: 40, fields: ['menu.page', 'race.players'] })).fields);
  /* from the title by the first pad: Players to 2 (up from Start wraps to the Players row), back to Start, the forecast, the first course */
  const grid = await seq([...tap('up'), ...tap('right'), ...tap('down'), ...tap('south', 0, 26), ...tap('south', 0, 36)], ['race.state', 'race.players', 'view.views', 'menu.page']);
  check(`${backend}: the first pad sets Players to 2 and starts the race, two views`, title['menu.page'] === P_MAIN && grid['race.players'] === 2 && (grid['race.state'] === GRID || grid['race.state'] === ON) && grid['view.views'] === 2, `title page ${title['menu.page']}, then players ${grid['race.players']}, state ${grid['race.state']}, views ${grid['view.views']}`);
  /* both pads ride: throttle on each */
  const both = await seq([[420, { south: true }, { south: true }], [1, { south: true }, { south: true }]], ['p0.speed', 'p1.speed', 'race.seat_cpu', 'p0.dist', 'p1.dist'], { looks: [{ frame: 420, shot: join(OUT, `${backend}-both.png`) }] });
  check(`${backend}: each pad rides its own craft`, both['p0.speed'] > 10 && both['p1.speed'] > 10 && both['race.seat_cpu'][1] === 0, `speeds ${f1(both['p0.speed'])} and ${f1(both['p1.speed'])} m/s, the computer on seat 2 ${both['race.seat_cpu'][1]}`);
  /* the second pad lets go: within 6 s the computer rides for it, and its throttle takes it back */
  const idle = await seq([[480, { south: true }, {}], [1, { south: true }, {}]], ['p1.speed', 'race.seat_cpu', 'p1.idle'], { looks: [{ frame: 480, shot: join(OUT, `${backend}-idle.png`) }] });
  const back = await seq([[30, { south: true }, { south: true }]], ['race.seat_cpu']);
  check(`${backend}: an idle second pad is ridden by the computer, and takes it back with its throttle`, idle['race.seat_cpu'][1] === 1 && idle['p1.speed'] > 8 && back['race.seat_cpu'][1] === 0, `after 8 s let go: computer ${idle['race.seat_cpu'][1]} at ${f1(idle['p1.speed'])} m/s (idle ${f1(idle['p1.idle'])} s); after a press ${back['race.seat_cpu'][1]}`);
  /* pause from the second pad, and on again from it */
  const paused = await seq(tap('start', 1), ['menu.page']), resumed = await seq(tap('start', 1), ['menu.page']);
  check(`${backend}: the second pad pauses and resumes`, paused['menu.page'] === 5 && resumed['menu.page'] === 0, `page ${paused['menu.page']} then ${resumed['menu.page']}`);
  /* the second seat never touched again: the first player finishes, the race closes within 30 s, the podium and results by the first pad */
  await cmds('finish');
  await seq([[2400, { south: true }, {}]], ['race.state'], { stopWhen: { field: 'race.state', equals: DONE } });
  const after = numify((await tool('frame', { op: 'step', frames: 6, fields: ['race.state', 'menu.page', 'race.fin_t', 'p1.finish', 'podium.on'] })).fields); /* the menu opens its page the tick after the race closes */
  check(`${backend}: with the second seat idle the race still closes, on the podium`, after['race.state'] === DONE && after['menu.page'] === P_PODIUM && after['race.fin_t'] <= 31 && after['p1.finish'] > 0, `state ${after['race.state']}, page ${after['menu.page']}, ${f1(after['race.fin_t'])} s after the line, P2's time ${f1(after['p1.finish'])}`);
  /* both pads let go (the throttle was held), then accept: the results */
  const res = await seq([[60], ...tap('south', 0, 16)], ['menu.page'], { looks: [{ frame: 79, shot: join(OUT, `${backend}-results.png`) }] });
  const fc = await seq(tap('south', 0, 16), ['menu.page']);
  check(`${backend}: the first pad goes on: results, the next day's forecast`, res['menu.page'] === P_RESULTS && fc['menu.page'] === P_FORECAST, `pages ${res['menu.page']}, ${fc['menu.page']}`);
  /* control: no takeover, the idle seat sits on the grid */
  await seq(tap('east', 0, 16));
  await cmds('sw p2_idle_cpu 0', 'race');
  const ctl = await seq([[600, { south: true }, {}]], ['p1.speed', 'race.seat_cpu']);
  await cmds('sw p2_idle_cpu 1');
  check(`${backend}: control, sw p2_idle_cpu 0 leaves the idle seat on the grid`, ctl['p1.speed'] < 2 && ctl['race.seat_cpu'][1] === 0, `${f1(ctl['p1.speed'])} m/s, computer ${ctl['race.seat_cpu'][1]}`);
  /* control: one player draws one view */
  await cmds('sw players 1', 'race');
  const one = numify((await tool('frame', { op: 'step', frames: 30, fields: ['view.views'] })).fields);
  check(`${backend}: control, one player draws one view`, one['view.views'] <= 1, `views ${one['view.views']}`);
  await tool('host', { op: 'shutdown' });
}
console.log(`romdev calls: ${calls}`);
process.exit(fail ? 1 : 0);
