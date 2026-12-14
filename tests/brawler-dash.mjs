// Run under with-gpu-suite.mjs. A real double tap and attack from the
// player picker exercises both crossfades, which a clip audit cannot see.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const rd = romdev({session:'brawler-dash-'+process.pid});
const cart = resolve(process.env.BRAWLER_DASH_CART || 'build/cart-wgpu/carts/brawler.wasc');
function dash(delay) {
  const rows = [];
  return fields => {
    const n = rows.length;
    rows.push({x:fields['game.px'][0], state:fields['game.state'][0],
               shoe:Array.from(fields['game.soles']).slice(6),
               heights:[1,4,7,10].map(i=>fields['game.soles'][i])});
    if (n===61+delay) return {stop:true,result:rows.slice(delay)};
    const right = n<3 || (n>=6 && n<18+delay);
    return {ports:[{axes:{lx:right ? 1 : 0},west:n===17+delay}],hold:1};
  };
}

async function run(gpu,index,hero,delay) {
  const loaded = await rd.load(cart,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
  assert.equal(loaded.gpu,gpu);
  const select = Array(index).fill([[{axes:{lx:1}},3],[{},34]]).flat();
  await rd.seq([[{},18],[{start:true},2],[{},18],[{start:true},2],[{},50],...select,[{west:true},2],[{},160]]);
  assert.equal((await rd.read('pick.heroes'))[0],hero);
  const {result:r} = await rd.policy(dash,{fields:['game.px','game.state','game.soles'],every:1,maxFrames:65+delay},delay);
  assert.equal(r.length,62);
  assert.ok(r.slice(18,52).every(row=>row.state===2),'expected the 34-tick attack');
  assert.ok(Math.abs(r[35].x-r[18].x-1.275)<.001,'running kick travel');
  const floor = Math.min(...r.slice(17).flatMap(row=>row.heights));
  assert.ok(floor>-.004,'sole sank '+(-1000*floor)+' mm into the street');
  // A one-frame switch to the kick planted a raised heel in one tick.
  for (let i=19;i<=21;i++)
    assert.ok(r[i-1].heights[0]-r[i].heights[0]<.20,'support heel snapped down');
  // A smooth heel can hide the toe whipping around it. Measure both
  // ends of the shoe in world space from takeoff through first contact.
  let peak = 0;
  for (let i=18;i<=23;i++) for (const j of [0,3]) {
    const a=r[i-1].shoe, b=r[i].shoe;
    peak = Math.max(peak, Math.hypot(b[j]-a[j], b[j+1]-a[j+1], b[j+2]-a[j+2]));
  }
  // The second input catches a different stride, with the shoe farther back.
  assert.ok(peak < (delay ? .61 : .52), 'shoe jumped '+(peak*100).toFixed(1)+' cm');
  const change = r[35].heights[2]-r[24].heights[2];
  assert.ok((hero===2 ? change : -change)>.06,'missing follow-through');
  for (const row of r.slice(53)) {
    assert.equal(row.state,0);
    assert.ok(row.heights.every(h=>Math.abs(h)<.004),'kick replayed during guard');
  }
  for (const key of ['cw.three.missing','cw.three.undrawn']) assert.equal(+await rd.read(key),0);
  console.log(gpu,hero,'delay',delay,'peak cm',(peak*100).toFixed(1),'lowest sole mm',(floor*1000).toFixed(2),'heel travel cm',(change*100).toFixed(1));
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu'])
    for (const delay of [0,7])
      for (const [index,hero] of [0,1,2,17].entries()) await run(gpu,index,hero,delay);
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
