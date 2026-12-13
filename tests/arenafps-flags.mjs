// Run under with-gpu-suite.mjs after building the arenafps_auto cart.
// At fixed cameras over Farmlands, check the visible cloth separately
// from the HUD, the glowing capture circle and passing soldiers.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { readImage } from '../deps/cartwheel-engine/tools/lib/png.mjs';
import { romdev } from './lib/romdev.mjs';

const gpu = process.argv[2] ?? 'gl';
assert.ok(['gl', 'webgpu'].includes(gpu));
const rd = romdev({ session: 'arena-flags-' + gpu });
const out = resolve('out/arena-flags', gpu);
mkdirSync(out, { recursive: true });

// Signed blue minus red avoids treating a bright white flag as team blue.
function inspect({ w, h, rgba }, side) {
  function tint(x, y) {
    const k = 4 * (y*w + x);
    return rgba[k+2] - rgba[k];
  }
  let count = 0, good = 0;
  for (let y = Math.round(.32*h); y < .50*h; y++) {
    for (let x = Math.round(.45*w); x < .58*w; x++) {
      const c = tint(x, y);
      if (side ? side*c > 64 : Math.abs(c) < 40) good++;
      count++;
    }
  }
  assert.ok(good/count > .75, 'flag colour lost, matching fraction ' + good/count);
  if (!side) return;
  // Follow the upper hem, far enough from the pole to see a travelling fold.
  const x = Math.round(.56*w);
  for (let y = Math.round(.15*h); y < .4*h; y++) {
    if (side*tint(x, y) > 78) return y/h;
  }
  assert.fail('upper hem missing');
}

try {
  await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'), gpu, {
    deterministicSeed: 1, deterministicStepMs: 1000/60
  });
  await rd.step(180);
  await rd.cmd('match 3 3 6 1');
  await rd.step(30);
  for (const [name, x, y, z, side] of [
    ['farm', -80, 5.223, 20, 1], ['quarry', 80, 8.223, -20, -1], ['crossroads', 0, 5.331, 0, 0]
  ]) {
    await rd.cmd('keyart at,' + [x+1.30,y+.36,z+2.33,x+.69,y-.10,z].join(',') + ' 0');
    const heights = [];
    for (const frames of (side ? [6,15,20] : [6])) {
      const path = resolve(out, name + '-' + frames + '.png');
      await rd.shot(path, frames);
      heights.push(inspect(readImage(path), side));
    }
    for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(key), 0, key);
    if (side) assert.ok(Math.max(...heights) - Math.min(...heights) > .008, name + ' flag frozen');
    console.log(gpu, name, 'ok');
  }
} catch (error) {
  console.error(error);
  await rd.bye(1);
}
await rd.bye(0);
