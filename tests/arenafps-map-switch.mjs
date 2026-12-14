// A direct four-seat Foundry -> Farmlands switch used to abort in Dawn
// during the first frame's buffer uploads. Starting a two-seat match first
// changed the allocation sequence and hid the failure.
// node deps/cartwheel-engine/tools/with-gpu-suite.mjs maps node tests/arenafps-map-switch.mjs [webgpu|gl]
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { romdev } from './lib/romdev.mjs';

const gpu = process.argv[2] ?? 'webgpu';
assert.ok(['webgpu', 'gl'].includes(gpu));
const rd = romdev({ session: 'arenafps-map-switch-' + gpu });
const cart = fileURLToPath(new URL('../build/cart-wgpu/carts/arenafps_auto.wasc', import.meta.url));
try {
  await rd.load(cart, gpu, { preferredSize: { width: 1920, height: 1080 }, deterministicSeed: 1 });
  await rd.step(240);
  assert.equal(await rd.read('game.arena'), 0);
  assert.equal(await rd.read('game.players'), 4);
  assert.equal(await rd.read('level.coplanar_left'), 0);
  assert.equal(await rd.read('nav.links'), 8);
  assert.equal(await rd.read('nav.links_connected'), 8);
  for (const name of ['cw.three.undrawn', 'cw.three.missing']) assert.equal(await rd.read(name), 0, name);
  for (const [arena, mode, players] of [[3, 3, 4], [4, 0, 1], [1, 1, 2], [3, 3, 4], [2, 0, 4], [0, 0, 4]]) {
    await rd.cmd('text scale 1');
    assert.equal((await rd.cmd(`match ${arena} ${mode} 5 ${players}`)).ok, true);
    await rd.step(160);
    assert.equal(await rd.read('game.arena'), arena);
    assert.equal(await rd.read('level.rotors'), [8,0,16,0,0][arena]);
    assert.equal(await rd.read('game.mode'), mode);
    assert.equal(await rd.read('game.players'), players);
    if (arena === 3) {
      // Farm buildings and stone outcrops reserve part of the hillside.
      // Keep room for the four background groups on both visits.
      assert.equal(await rd.read('crowd.zones'), 4);
      assert.ok(await rd.read('crowd.figures') > 0);
    }
    if (arena === 4) assert.equal(await rd.read('level.coplanar_left'), 0, 'Skyvault stair and bridge inlays');
    if (arena <= 2) {
      assert.equal(await rd.read('level.coplanar_left'), 0);
      assert.equal(await rd.read('nav.links'), [8,10,20][arena]);
      assert.equal(await rd.read('nav.links_connected'), await rd.read('nav.links'));
    }
    for (const name of ['cw.three.undrawn', 'cw.three.missing']) assert.equal(await rd.read(name), 0, name);
    console.log(gpu, 'arena', arena, 'players', players, 'ok');
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
