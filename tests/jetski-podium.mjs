// The podium after a championship race, on the cart through romdev, GL and WebGPU, on every course: over the line the
// first three are parked on the judges' pier's tiers (1st in the middle and highest) with their arms up, their names
// and places over them, and the pad alone goes on from it to the results and to the next day's forecast.
// Grounding, as drawn: each parked hull's lowest point within 3 cm of its tier's top, every pile's foot in the bed,
// the deck's underside over the water the whole time, the camera over open water. Control (must fail): sw
// podium_lift 0.4 stands the craft 0.4 m over their tiers.
//   node tests/jetski-podium.mjs [--gl] [--webgpu] [--cart <path>] [--courses 0,1,2,3,4]
// romdev in ranges: one request a podium (its commands, reads and shot at looks on a fixed schedule), about 30 a run.
import { ROMDEV_URL } from './lib/romdev-url.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/podium');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/jetski.wasc')));
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') || arg('--gpu') === 'webgpu' ? ['webgpu'] : ['gl', 'webgpu'];
const COURSES = arg('--courses', '0,1,2,3,4').split(',').map(Number);
mkdirSync(OUT, { recursive: true });
const H = { 'Content-Type': 'application/json', 'x-romdev-session': process.env.JETSKI_SESSION || 'jetski-podium', 'x-romdev-agent': 'jetski-podium' };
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
const num = (v) => (Array.isArray(v) ? v.map(Number) : +v);
/* a press and its settle, the page and the podium flag read at its end: one request */
const press = async (button) => { const r = await tool('input', { op: 'sequence', steps: [{ input: { ports: [{ [button]: true }] }, frames: 3 }, { input: { ports: [{}] }, frames: 16 }], fields: ['menu.page', 'podium.on'] }); return { page: +r.fields['menu.page'], on: +r.fields['podium.on'] }; };
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const f2 = (v) => (+v).toFixed(2);
const P_RESULTS = 6, P_FORECAST = 7, P_PODIUM = 8;
const FIELDS = ['podium.on', 'podium.meas', 'podium.who', 'race.order', 'podium.label', 'p0.finish_pose', 'podium.site', 'podium.why'];

/* a championship race on this course to the line (the human first, or in a place), held on the podium for five
 * seconds: ONE request, its commands, the page, the shot and the fields at looks on a fixed schedule */
async function podium(backend, course, { place = 1, pre = [], craft = 0, shot = true } = {}) {
  const path = join(OUT, `${backend}-c${course}${craft ? '-stand' : ''}${pre.length ? '-ctl' : ''}.png`);
  const r = await tool('frame', { op: 'step', frames: 840, looks: [
    { frame: 0, commands: [...pre, `craft ${craft}`, 'mode 0', `course ${course}`, 'no_dq 1', 'race'] },
    { frame: 210, commands: [`finish ${place}`] },
    { frame: 535, fields: ['menu.page'] }, // the finish shows for 4.5 s, then the podium
    { frame: 838, fields: FIELDS, ...(shot ? { shot: path } : {}) }, // five seconds on it, the cart measuring every frame
  ] });
  const lr = r.lookResults, fl = lr[3].fields;
  return { page: +lr[2].fields['menu.page'], on: +fl['podium.on'], meas: num(fl['podium.meas']), who: num(fl['podium.who']), order: num(fl['race.order']), label: num(fl['podium.label']), pose: num(fl['p0.finish_pose']), site: num(fl['podium.site']), why: num(fl['podium.why']) };
}
for (const backend of BACKENDS) {
  console.log(`--- ${backend}`);
  const l = await tool('loadMedia', { platform: 'wasmcart', isolatedSave: true, path: CART, gpuPower: 'low-power', ...(backend === 'gl' ? { wgpu: false } : {}) });
  if (!l.loaded) { console.error(JSON.stringify(l).slice(0, 300)); await bye(3); }
  await tool('frame', { op: 'step', frames: 3720 }); /* the load and its warm-up, as the old loop ran (cw.loading is an array: its wait for 0 always ran out) */
  for (const course of COURSES) {
    const s = await podium(backend, course);
    const [gap, pile, wet, camLow, camLand, n] = s.meas;
    const tag = `${backend} course ${course}`;
    check(`${tag}: the race ends on the podium, the first three on it in order`, s.page === P_PODIUM && s.on === 1 && s.who.join() === s.order.slice(0, 3).join(), `page ${s.page}, on ${s.on}, tiers ${s.who}, order ${s.order}, places turned down ${s.why}`);
    check(`${tag}: each parked hull on its tier (within 3 cm)`, Math.abs(gap) <= 0.03 && n >= 250, `worst ${f2(gap)} m over ${n} frames`);
    check(`${tag}: every pile's foot in the bed, the deck's underside dry`, pile <= 0 && wet < 0, `pile foot ${f2(pile)} m over the bed, water ${f2(wet)} m against the underside`);
    check(`${tag}: the camera over open water`, camLow >= 1.0 && camLand === 0, `lowest ${f2(camLow)} m over the water, ${camLand} frames over land`);
    const W = 1920, Hh = 1080, inside = [0, 1, 2].every((k) => s.label[k * 2] > 0 && s.label[k * 2] < W && s.label[k * 2 + 1] > 0 && s.label[k * 2 + 1] < Hh);
    check(`${tag}: each place's name over its rider, in the picture`, inside && s.label[0] > Math.min(s.label[2], s.label[4]) && s.label[0] < Math.max(s.label[2], s.label[4]), `labels ${s.label.map((v) => v.toFixed(0))}`);
    check(`${tag}: the winner has their arms up`, s.pose[2] > 0.05 && s.pose[3] > 0.99, `glove ${f2(s.pose[2])} m over the head, pose ${f2(s.pose[3])}`);
    if (course === COURSES[0]) {
      /* the pad alone: accept on the podium goes to the results (the podium behind them), accept again to the forecast */
      const a = await press('south'), b = await press('south');
      check(`${tag}: the pad goes on: podium, results, forecast`, a.page === P_RESULTS && a.on === 1 && b.page === P_FORECAST && b.on === 0, `after one press page ${a.page} (podium ${a.on}), after two ${b.page} (podium ${b.on})`);
      await press('east');
    }
  }
  /* a slower finish: third over the line, the winner a rival */
  const third = await podium(backend, COURSES[0], { place: 3, shot: false });
  check(`${backend}: third over the line, on the third tier`, third.who[2] === 0 && third.who[0] !== 0 && Math.abs(third.meas[0]) <= 0.03, `tiers ${third.who}, gap ${f2(third.meas[0])}`);
  /* the stand-up on its tier too */
  const stand = await podium(backend, COURSES[0], { craft: 1 });
  check(`${backend}: the stand-up parked on its tier`, Math.abs(stand.meas[0]) <= 0.03 && stand.on === 1, `gap ${f2(stand.meas[0])}`);
  /* control: the craft lifted 0.4 m off their tiers must fail the grounding bound */
  const ctl = await podium(backend, COURSES[0], { pre: ['sw podium_lift 0.4'] });
  check(`${backend}: control, sw podium_lift 0.4 fails the 3 cm bound`, Math.abs(ctl.meas[0]) > 0.03, `gap ${f2(ctl.meas[0])}`);
  /* control: sw podium 0, straight to the results */
  const none = await podium(backend, COURSES[0], { pre: ['sw podium_lift 0', 'sw podium 0'], shot: false });
  check(`${backend}: control, sw podium 0 goes straight to the results`, none.page === P_RESULTS && none.on === 0, `page ${none.page}`);
  await tool('host', { op: 'shutdown' });
}
console.log(`romdev calls: ${calls}`);
process.exit(fail ? 1 : 0);
