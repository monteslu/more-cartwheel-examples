// Run under with-gpu-suite.mjs. Replay the buffered combo in the street,
// including the crossfade between clips and the lunge from the simulation.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const rd = romdev({ session: 'brawler-combo-' + process.pid });
const auto = resolve('build/cart-wgpu/carts/brawler_auto.wasc');
const cart = resolve('build/cart-wgpu/carts/brawler.wasc');

function chain() {
  const rows = [];
  return fields => {
    const n = rows.length;
    rows.push([fields['game.px'][0], ...fields['game.soles']]);
    if (n === 74) return {stop:true,result:rows};
    return {ports:[{west:n===5 || n===14,north:n===28}],hold:1};
  };
}

async function run(gpu, index, hero, wall) {
  await rd.load(wall ? auto : cart,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
  if (wall) {
    // Hold the crowd away from the left boundary so the combo never hits.
    await rd.step(5);
    await rd.cmd('hero 0 '+hero);
    await rd.cmd('stage 0');
    await rd.cmd('human 1');
    await rd.cmd('freeze 1 -1.5707963');
    await rd.seq([[{},160],[{axes:{lx:-1}},64],[{},25]]);
  } else {
    const select = Array(index).fill([[{axes:{lx:1}},3],[{},34]]).flat();
    await rd.seq([[{},18],[{start:true},2],[{},18],[{start:true},2],[{},50],...select,[{west:true},2],[{},160]]);
    assert.equal((await rd.read('pick.heroes'))[0],hero);
  }
  const {result: rows} = await rd.policy(chain,{fields:['game.px','game.soles'],every:1,maxFrames:80});
  if (wall) assert.ok(Math.abs(rows[55][0]-rows[20][0]) < .001);
  else assert.ok(Math.abs(rows[55][0]-rows[5][0]-(.65+.75+19/60)) < .001);
  // Both ends of the supporting shoe stay on the street during the
  // punches. The launcher turns on its ankle as the right leg rises.
  let peak = 0;
  for (const [foot,start,end] of [[7,6,13],[1,13,19],[7,20,28],[1,28,35],[7,66,73]]) {
    for (let t=start; t<=end; t++) for (const i of [foot,foot+3]) {
      const r = rows[t], a = rows[start];
      assert.ok(Math.abs(r[i+1]) < .006,hero+' lost contact at '+t);
      peak = Math.max(peak,Math.hypot(r[i]-a[i],r[i+2]-a[i+2]));
    }
  }
  assert.ok(peak < .006,hero+' support drift '+peak);
  // Project the ankle onto the sole between the heel and toe probes.
  const pivot = (t,i) => rows[t][i] + (rows[t][i+3]-rows[t][i]) * .086/.281;
  for (let t=39; t<=65; t++) {
    const drift = Math.hypot(...[1,3].map(i => pivot(t,i)-pivot(39,i)));
    assert.ok(drift < .006,hero+' pivot drift '+drift+' at '+t);
  }
  const sole = t => Math.min(rows[t][8],rows[t][11]);
  assert.ok(sole(48) > .72 && sole(54) > sole(48)+.27 && sole(66) < .006);
  for (const key of ['cw.three.missing','cw.three.undrawn']) assert.equal(+await rd.read(key),0);
  console.log(gpu,hero,wall?'wall':'open','support drift mm',(peak*1000).toFixed(2),'rising kick m',sole(54).toFixed(2));
}

async function impact(gpu) {
  await rd.load(auto,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
  await rd.step(5);
  await rd.cmd('human 1');
  await rd.cmd('freeze 1 1.5707963');
  await rd.step(160);
  const offset = (await rd.read('game.px'))[0] - Number(await rd.read('game.cam')) + 1.23;
  await rd.cmd('spawn 3 '+offset+' -1.2');
  await rd.seq([[{west:true},1],[{},8]]);
  assert.equal(+await rd.read('game.hits'),1);
  const pose = await rd.read('game.soles');
  for (let t=0; t<6; t++) {
    await rd.step(1);
    const held = await rd.read('game.soles');
    assert.ok(held.every((v,i) => Math.abs(v-pose[i]) < .001),'pose moved during hit stop');
  }
}

try {
  for (const gpu of process.argv.slice(2).length ? process.argv.slice(2) : ['gl','webgpu']) {
    await impact(gpu);
    for (const [index,hero] of [0,1,2,17].entries()) for (const wall of [true,false]) await run(gpu,index,hero,wall);
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
