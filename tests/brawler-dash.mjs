// Run under with-gpu-suite.mjs. A real double tap and attack from the
// player picker exercises both crossfades, which a clip audit cannot see.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const rd = romdev({session:'brawler-dash-'+process.pid});
const cart = resolve(process.env.BRAWLER_DASH_CART || 'build/cart-wgpu/carts/brawler.wasc');
function dash() {
  const rows = [];
  return fields => {
    const n = rows.length;
    rows.push({x:fields['game.px'][0], state:fields['game.state'][0],
               heights:[1,4,7,10].map(i=>fields['game.soles'][i])});
    if (n===61) return {stop:true,result:rows};
    const right = n<3 || (n>=6 && n<18);
    return {ports:[{axes:{lx:right ? 1 : 0},west:n===17}],hold:1};
  };
}

async function run(gpu,index,hero) {
  const loaded = await rd.load(cart,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
  assert.equal(loaded.gpu,gpu);
  const select = Array(index).fill([[{axes:{lx:1}},3],[{},34]]).flat();
  await rd.seq([[{},18],[{start:true},2],[{},18],[{start:true},2],[{},50],...select,[{west:true},2],[{},160]]);
  assert.equal((await rd.read('pick.heroes'))[0],hero);
  const {result:r} = await rd.policy(dash,{fields:['game.px','game.state','game.soles'],every:1,maxFrames:65});
  assert.equal(r.length,62);
  assert.ok(r.slice(18,52).every(row=>row.state===2),'expected the 34-tick attack');
  assert.ok(Math.abs(r[35].x-r[18].x-1.275)<.001,'running kick travel');
  const floor = Math.min(...r.slice(17).flatMap(row=>row.heights));
  assert.ok(floor>-.004,'sole sank '+(-1000*floor)+' mm into the street');
  // A one-frame switch to the kick planted a raised heel in one tick.
  for (let i=19;i<=21;i++)
    assert.ok(r[i-1].heights[0]-r[i].heights[0]<.20,'support heel snapped down');
  const change = r[35].heights[2]-r[24].heights[2];
  assert.ok((hero===2 ? change : -change)>.06,'missing follow-through');
  for (const row of r.slice(53)) {
    assert.equal(row.state,0);
    assert.ok(row.heights.every(h=>Math.abs(h)<.004),'kick replayed during guard');
  }
  for (const key of ['cw.three.missing','cw.three.undrawn']) assert.equal(+await rd.read(key),0);
  console.log(gpu,hero,'lowest sole mm',(floor*1000).toFixed(2),'heel travel cm',(change*100).toFixed(1));
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu'])
    for (const [index,hero] of [0,1,2,17].entries()) await run(gpu,index,hero);
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
