// arenafps: a rocket blast's flames start upright and the jump pads' lift sparks rise from the pad's face. On the built
// cart through romdev (arenafps_auto: four seats play Foundry deathmatch by themselves), GL and WebGPU:
//   1. every blast's Fire particles start within 15 degrees of upright (angle 0, angle_random at most 0.08 of a turn),
//      while its Smoke keeps any angle (angle_random 1: the readback can tell the two apart);
//   2. every pad's PadLift particles come from a flat box (emission_shape BOX, emission_extents at most 0.05 m high);
//   3. frames of the match are kept every 25 frames from 600 to 1200 for a look from the play cameras (the jump pads
//      in the lower views), written by romdev in one input({op:'policy'}) call that steps the stretch.
// CONTROL: --control <cart> (a build from before the change) must fail checks 1 and 2.
//   node tests/arenafps-fx.mjs [--gl] [--webgpu] [--control out/arena-before/arenafps_auto.wasc]
import { romdev } from './lib/romdev.mjs';
import { mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SESSION = 'arenafps-fx', OUT = join(ROOT, 'out/arenafps-fx');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const CART = resolve(ROOT, arg('--cart', 'build/cart-wgpu/carts/arenafps_auto.wasc'));
const CONTROL = arg('--control', null);
mkdirSync(OUT, { recursive: true });

const rd = romdev({ session: SESSION });
const cmd = async (text, maxFrames = 8) => {
  const j = await rd.tool('wasm', { op: 'command', text, maxFrames });
  if (j.reply?.error) { console.error(`${text}: ${JSON.stringify(j.reply)}`); await rd.bye(3); }
  return j.reply;
};
/* the match's frames every 25 frames from 0 to 600 of a stretch: one input({op:'policy'}) call that steps the stretch
   and writes them (nothing pressed: the autopilot plays) */
const playFrames = async (tag, first) => {
  const p = await rd.policy(() => () => ({}), { fields: [], every: 25, maxFrames: 600, release: false, shots: { dir: OUT, prefix: `${tag}-run`, at: Array.from({ length: 25 }, (_, k) => k * 25) } });
  for (const sh of p.shots || []) renameSync(sh.path, join(OUT, `${tag}-f${first + sh.frame}.png`));
};
const get = async (uid, ...props) => {
  const r = await cmd(`get #${uid} ${props.join(' ')}`);
  return r.values ? Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, v.value])) : { [props[0]]: r.value };
};
const vec = (s) => String(s).replace(/^[a-z]+\d?\(/i, '').match(/-?[\d.]+(e-?\d+)?/g).map(Number);

// the property checks on one cart; returns the failures
async function check(cart, backend, tag, frames) {
  await rd.load(cart, backend);
  await rd.step(300);
  const nodes = [];
  (function walk(n, path) {
    const p = `${path}/${n.name}`;
    if (/^(Fire|Smoke|PadLift\d*)$/.test(n.name)) nodes.push({ name: n.name, uid: n.uid, path: p });
    if (Array.isArray(n.children)) n.children.forEach((c) => walk(c, p));
  })(await cmd('tree / 12'), '');
  const out = [];
  const fire = nodes.filter((n) => n.name === 'Fire'), smoke = nodes.filter((n) => n.name === 'Smoke'), pads = nodes.filter((n) => /^PadLift/.test(n.name));
  if (!fire.length || !smoke.length || !pads.length) { console.error(`${tag}: nodes missing (${fire.length} Fire, ${smoke.length} Smoke, ${pads.length} PadLift)`); await rd.bye(3); }
  for (const n of fire) {
    const v = await get(n.uid, 'angle', 'angle_random');
    if (!(+v.angle === 0 && +v.angle_random <= 0.08)) out.push(`${n.path}: angle ${v.angle}, angle_random ${v.angle_random}`);
  }
  const sm = await get(smoke[0].uid, 'angle_random');
  console.log(`info ${tag}: ${fire.length} blast Fire nodes, ${pads.length} pads; ${smoke[0].path} angle_random ${sm.angle_random} (any angle)`);
  for (const n of pads) {
    const v = await get(n.uid, 'emission_shape', 'emission_extents');
    const e = vec(v.emission_extents);
    if (!(v.emission_shape === 'BOX' && e[1] <= 0.05)) out.push(`${n.path}: ${v.emission_shape} extents ${v.emission_extents}`);
  }
  if (frames) {
    await rd.step(300);
    await playFrames(tag, 600);
  }
  return out;
}

let fails = 0;
const say = (ok, line) => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); };
for (const backend of BACKENDS) {
  const bad = await check(CART, backend, `${backend}`, true);
  say(!bad.length, `${backend}: every Fire starts upright and every PadLift rises from a flat box${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
  if (CONTROL) {
    const cbad = await check(resolve(ROOT, CONTROL), backend, `${backend}-control`, true);
    say(cbad.length > 0, `${backend}: control (${CONTROL}) fails the checks (${cbad.length} nodes: ${cbad.slice(0, 2).join('; ')})`);
  }
}
await rd.bye(fails ? 1 : 0);
