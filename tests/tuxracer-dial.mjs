// Hold jump while paddling on Bumpy Ride. The speed band and unit must
// survive every text size. Only the blue charge arc should empty on release.
// node deps/cartwheel-engine/tools/with-gpu-suite.mjs tux-dial node tests/tuxracer-dial.mjs [--gl|--webgpu]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readImage } from '../deps/cartwheel-engine/tools/lib/png.mjs';
import { romdev } from './lib/romdev.mjs';

const rd = romdev({ session: 'tuxracer-dial-' + process.pid });
const backends = process.argv.includes('--gl') ? ['gl'] : process.argv.includes('--webgpu') ? ['webgpu'] : ['gl', 'webgpu'];
const out = resolve('out/tuxracer-dial');
mkdirSync(out, { recursive: true });

function inspect(path, held) {
  const { w, h, rgba } = readImage(path);
  const scale = h / 540;
  let speed = 0, charge = 0, unit = 0;
  // Count opaque HUD colours inside the bottom-right dial, allowing
  // rounding differences between GL and WebGPU render targets.
  for (let y = Math.floor(h - 290 * scale); y < h; y++) {
    for (let x = Math.floor(w - 290 * scale); x < w; x++) {
      const i = 4 * (y * w + x);
      const near = (r, g, b) => Math.abs(rgba[i] - r) <= 2 && Math.abs(rgba[i + 1] - g) <= 2 && Math.abs(rgba[i + 2] - b) <= 2;
      if (near(56, 245, 199)) speed++;
      if (near(71, 201, 255)) charge++;
      if (near(186, 224, 247)) unit++;
    }
  }
  const area = scale ** 2;
  assert.ok(speed > 200 * area, path + ': missing speed band');
  assert.ok(unit > 40 * area, path + ': missing km/h');
  assert.ok(held ? charge > 100 * area : charge < 10 * area, path + ': incorrect jump charge');
  return charge / area;
}

try {
  for (const backend of backends) {
    await rd.load(resolve('build/cart-wgpu/carts/tuxracer.wasc'), backend, { deterministicSeed: 1, deterministicStepMs: 1000 / 60 });
    await rd.step(120);
    await rd.cmd('race bumpy_ride cloudy');
    await rd.step(410);
    await rd.set({ west: true, south: true });
    const charges = [];
    for (const scale of [1, 1.25, 1.5, 2]) {
      assert.equal((await rd.cmd('text scale ' + scale)).scale, scale);
      const path = resolve(out, backend + '-' + scale + '.png');
      await rd.shot(path, 25);
      charges.push(inspect(path, true));
    }
    assert.ok(charges[2] > charges[0] * 1.5, 'jump charge should grow while held');
    await rd.set({});
    const released = resolve(out, backend + '-released.png');
    await rd.shot(released, 65);
    inspect(released, false);
    for (const field of ['missing', 'undrawn']) assert.equal(await rd.read('cw.three.' + field), 0);
    await rd.tool('host', { op: 'shutdown' });
    console.log(backend, 'dial passed at 100%, 125%, 150% and 200%');
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
