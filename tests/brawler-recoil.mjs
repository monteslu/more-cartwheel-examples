// Run under with-gpu-suite.mjs. Interrupt a fully extended kick (Dolly's
// headbutt), then deliver a heavier hit once the fighter is back in guard.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {romdev} from './lib/romdev.mjs';

const rd = romdev({session:'brawler-recoil-'+process.pid});
function course() {
  const rows = [];
  return f => {
    const n = rows.length;
    rows.push([f['game.state'][0], ...f['game.soles']]);
    if (n >= 89) return {stop:true,result:rows};
    return {ports:[{north:n===0}],hold:1};
  };
}

async function check(hero,gpu) {
  await rd.load(resolve('build/cart-wgpu/carts/brawler_auto.wasc'),gpu,
    {deterministicSeed:1,deterministicStepMs:1000/60});
  await rd.step(5);
  for (const c of ['hero 0 '+hero,'stage 0','human 1','freeze 1 1.5707963','hurtat 189 p0 0','hurtat 220 p0 1'])
    await rd.cmd(c);
  await rd.step(160);
  const {result:rows} = await rd.policy(course,{fields:['game.state','game.soles'],every:1,maxFrames:95});
  const impacts = rows.flatMap(([state],i)=>state===7 && rows[i-1][0]!==7 ? [i] : []);
  assert.equal(impacts.length,2);
  const [light,heavy] = impacts;
  assert.equal(rows[light-1][0],2);
  assert.equal(rows[heavy-1][0],0);
  assert.equal(rows.at(-1)[0],0);
  const heights = rows.map(row=>[2,5,8,11].map(i=>row[i]));
  if (hero!==17) assert.ok(Math.max(...heights[light])>1,'kick never extended');
  let drop = 0;
  for (let t=light+1;t<=light+12;t++)
    for (let j=0;j<4;j++) drop = Math.max(drop,heights[t-1][j]-heights[t][j]);
  assert.ok(Math.min(...heights.slice(light,light+12).flat())>-.006,"shoe sank through pavement");
  const floor = Math.max(...heights.slice(light+12).flat().map(Math.abs));
  console.log(gpu,hero,'peak descent',drop.toFixed(4),'settled sole error',floor.toFixed(4));
  assert.ok(drop<.35,'leg snapped down during interruption');
  assert.ok(floor<.006,'feet lifted during recoil or recovery');
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu'])
    for (const hero of [0,1,2,17]) await check(hero,gpu);
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
