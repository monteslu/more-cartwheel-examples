// Run under with-gpu-suite.mjs. Check the live guard, including the second
// gesture when a fighter enters partway through the shared idle window.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {romdev} from './lib/romdev.mjs';

const cart = resolve(process.env.BRAWLER_GUARD_CART || 'build/cart-wgpu/carts/brawler_auto.wasc');
const rd = romdev({session:"guards-"+process.pid});
for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
  try {
    await rd.load(cart,gpu,{preferredSize:{width:800,height:450},deterministicSeed:1,deterministicStepMs:1000/60});
    await rd.step(30);
    await rd.cmd('freeze 1 -.24');
    for (const hero of [1,2,0,17]) {
      await rd.cmd('hero 0 '+hero);
      await rd.cmd('players 1');
      let last = 0;
      const frames = {};
      for (const sample of [28,46,66,86,133]) {
        // Dolly's first guard starts later in the idle cycle.
        const t = sample + (hero === 17 ? 183 : 0);
        await rd.step(t-last);
        last = t;
        const f = frames[sample] = await rd.cmd('expression 0');
        assert.equal(f.def,hero);
        assert.equal(f.clip === 'idle2',sample < 133,JSON.stringify(f));
      }
      if (hero === 1) assert.ok(frames[46].anger > .17 && frames[86].grin > .18);
      if (hero === 2) assert.ok(frames[28].grin > .25 && frames[66].grin > .5);
      if (hero === 0) assert.ok(frames[28].effort > .45 && frames[46].snarl > .14);
      if (hero === 17) assert.ok(frames[46].snarl > .25 && frames[66].effort > .4);
      const f = frames[133];
      assert.ok(Math.max(f.effort,f.grin,f.snarl,f.anger) < .03);
      console.log(gpu,hero,'guard and recovery passed');
    }
  } catch (err) { console.error(err); await rd.bye(1); }
}
await rd.bye(0);
