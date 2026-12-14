// Run under with-gpu-suite.mjs. Interrupt a moving stride on either
// leg, then repeat while turning. Sample both ends of both shoes.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const rd = romdev({session:'brawler-strikes-'+process.pid});
const cart = resolve(process.env.BRAWLER_STRIKE_CART || 'build/cart-wgpu/carts/brawler.wasc');

function step(delay,reverse) {
  const rows = [];
  return f => {
    const n = rows.length;
    rows.push([f['game.state'][0], ...f['game.soles']]);
    if (n===delay+17) return {stop:true,result:rows.slice(delay)};
    const lx = n<delay ? 1 : n===delay ? (reverse ? -1 : 1) : 0;
    return {ports:[{axes:{lx},west:n===delay}],hold:1};
  };
}

async function run(gpu,index,hero,delay,reverse) {
  const loaded = await rd.load(cart,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
  assert.equal(loaded.gpu,gpu);
  const select = Array(index).fill([[{axes:{lx:1}},3],[{},34]]).flat();
  await rd.seq([[{},18],[{start:true},2],[{},18],[{start:true},2],[{},50],...select,[{west:true},2],[{},160]]);
  assert.equal((await rd.read('pick.heroes'))[0],hero);
  const {result:rows} = await rd.policy(step,{fields:['game.state','game.soles'],every:1,maxFrames:delay+21},delay,reverse);
  assert.equal(rows[0][0],1,'missing stride');
  assert.ok(rows.slice(1).every(r=>r[0]===2),'expected punch');
  const label = gpu+' hero '+hero+' after '+delay+' ticks';
  let peak=0, entry=0;
  for (let t=1;t<rows.length;t++) {
    const r=rows[t], a=rows[t-1];
    const low=Math.min(r[2],r[5],r[8],r[11]);
    assert.ok(low>-.004,label+' below street at '+t);
    if (t>=4) assert.ok(low<.006,label+' missing support at '+t);
    for (const i of [1,4,7,10]) {
      const d=Math.hypot(r[i]-a[i],r[i+1]-a[i+1],r[i+2]-a[i+2]);
      if (t===2) entry=Math.max(entry,d);
      peak=Math.max(peak,d);
    }
  }
  // Frame one is the outgoing gait. Frame two used to swap the legs
  // abruptly. A reversal also rotates the body through half a turn.
  assert.ok(entry<(reverse ? .34 : .16),label+' shoe snapped '+entry);
  assert.ok(peak<(reverse ? .41 : .34),label+' peak '+peak);
  console.log(label,{entry,peak,hash:await rd.read('game.hash')});
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    for (const [index,hero] of [0,1,2,17].entries()) {
      for (const delay of hero===1 ? [5,12,22,30] : [12,22]) await run(gpu,index,hero,delay,false);
      await run(gpu,index,hero,15,true);
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
