// Capture the occupied pickup from the normal third-person driving camera.
// Run from the repo root after building the arenafps_auto cart.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { romdev } from '../../../tests/lib/romdev.mjs';

const rd = romdev({ session: 'arena-launcher-' + process.pid });
const out = resolve('out/arenafps-launcher');
mkdirSync(out, { recursive: true });
try {
  await rd.load(resolve('build/cart-wgpu/carts/arenafps_auto.wasc'), 'gl', {
    deterministicSeed: 1, deterministicStepMs: 1000 / 60
  });
  await rd.step(180);
  await rd.cmd('match 3 0 0 1');
  await rd.step(20);
  await rd.cmd('truck 0 0 place');
  await rd.step(11);
  await rd.seq([[{ r3: true }, 2], [{}, 25], [{ north: true }, 2], [{}, 19],
    [{ axes: { rx: .32, ry: -.25 }, south: true }, 38]]);
  await rd.shot(resolve(out, 'shot-2.png'));
  const truck = await rd.cmd('truck 0 0');
  assert.equal(truck.driver, truck.seat);
  assert.ok(truck.cpu);
  for (const key of ['cw.three.undrawn', 'cw.three.missing']) assert.equal(await rd.read(key), 0);
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
