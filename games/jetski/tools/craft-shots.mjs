// Pictures of the human's sit-down up close, on the cart through romdev, GL and WebGPU: at rest on the grid and at speed,
// from its right side, its left side, three-quarters from behind on each side (sw cam_side, cam_az, cam_up) and from the
// race camera. To look at the model as players see it (tools/make-craft.py).
//   node games/jetski/tools/craft-shots.mjs <out dir> [--gl] [--webgpu] [--cart <path>] [--course <n>]
// romdev in ranges: a command batch and one stepped sequence (its shot at its end) a picture, about 25 requests a backend.
import { ROMDEV_URL } from '../../../tests/lib/romdev-url.mjs';
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const OUT = resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : join(ROOT, 'out/craft-shots'));
const CART = resolve(arg('--cart', join(ROOT, 'build/cart-wgpu/carts/jetski.wasc')));
const COURSE = +arg('--course', 0);
const BACKENDS = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
mkdirSync(OUT, { recursive: true });
const H = { 'Content-Type': 'application/json', 'x-romdev-session': process.env.JETSKI_SESSION || 'jetski-craft-shots', 'x-romdev-agent': 'jetski-craft-shots' };
const bye = async (code) => { try { await fetch(ROMDEV_URL + '/tool/host', { method: 'POST', headers: H, body: '{"op":"shutdown"}', signal: AbortSignal.timeout(30000) }); } catch {} process.exit(code); };
const tool = async (name, args) => {
  const r = await fetch(`${ROMDEV_URL}/tool/${name}`, { method: 'POST', headers: H, body: JSON.stringify(args) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok || j?.error) { console.error(`romdev ${name}: ${t.slice(0, 400)}`); await bye(3); }
  return j;
};
const cmds = (...texts) => tool('wasm', { op: 'command', texts });
/* frames of one pad's input as one request, a shot on its last frame */
const seq = (frames, pad, shot) => tool('input', { op: 'sequence', steps: [{ input: { ports: [pad] }, frames }], looks: [{ frame: frames - 1, shot }], fields: ['p0.speed'] });
/* the looks: [name, cam_side metres (0: the race camera), cam_az degrees toward the stern, cam_up metres] */
const LOOKS = [['side', 3.2, 0, 0.5], ['rear34', 3.6, 50, 1.3], ['lside', 3.2, 180, 0.5], ['lrear34', 3.6, 130, 1.3], ['race', 0, 0, 0.5]];
for (const backend of BACKENDS) {
  const l = await tool('loadMedia', { platform: 'wasmcart', path: CART, gpuPower: 'low-power', ...(backend === 'gl' ? { wgpu: false } : {}) });
  if (!l.loaded) { console.error(JSON.stringify(l).slice(0, 300)); await bye(3); }
  await tool('frame', { op: 'step', frames: 3720 }); /* the load and its warm-up */
  await cmds('quality high', `course ${COURSE}`, 'mode 0', 'sw players 1', 'no_dq 1', 'race');
  await tool('frame', { op: 'step', frames: 800 }); /* the grid's first splash soaks every racer: dry by now */
  for (const [phase, pad, frames] of [['rest', {}, 2], ['speed', { south: true }, 4]]) {
    if (phase === 'speed') { await cmds('sw cam_side 0'); await seq(420, pad, join(OUT, `${backend}-race-speed.png`)); }
    for (const [name, side, az, up] of LOOKS) {
      if (name === 'race' && phase === 'speed') continue; /* (taken at the end of the run up) */
      await cmds(`sw cam_side ${side}`, `sw cam_az ${az}`, `sw cam_up ${up}`);
      const r = await seq(name === 'race' ? 30 : frames, pad, join(OUT, `${backend}-${name}-${phase}.png`));
      console.log(`${backend} ${name}-${phase}: speed ${(+r.fields['p0.speed']).toFixed(1)} m/s`);
    }
  }
  await tool('host', { op: 'shutdown' });
}
process.exit(0);
