// Run under with-gpu-suite.mjs. Follow the rendered eye axes and both
// wrists while the panel clock runs and the completed fight stays frozen.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';
const rd = romdev({ session: 'portraits-' + process.pid });

function sample() {
  const rows = [];
  return f => {
    rows.push([f['sim.hash'], ...f['fighter.gaze'], ...f['fighter.pair']]);
    if (rows.length === 280) return { stop: true, result: rows };
    return { ports: [{}, {}], hold: 1 };
  };
}
const fields = ['sim.hash', 'fighter.gaze', 'fighter.pair'];
async function capture() {
  const {result} = await rd.policy(sample, {fields, every: 1, maxFrames: 284});
  assert.equal(result.length, 280);
  for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(+(await rd.read(key)), 0);
  return result;
}
const gaze = (r, seat) => r.slice(1+6*seat, 7+6*seat);
const error = eyes => Math.acos(Math.min(1,eyes[0],eyes[1]))*180/Math.PI;
const span = values => Math.max(...values)-Math.min(...values);

async function check(gpu, id, winner) {
  await rd.cmd('screen select '+id+' '+id+' 0');
  const select = await capture();
  assert.equal(await rd.read('game.panel'), 0);
  for (let side=0; side<2; side++) {
    const rows = select.map((r,t)=>({beat:(t+71*side+29*id)%278, eyes:gaze(r,side)})).slice(20);
    const lens = rows.filter(r=>r.beat<145 || r.beat>260);
    const glance = rows.filter(r=>r.beat>=188 && r.beat<=204);
    const worst = Math.max(...lens.map(r=>error(r.eyes)));
    const turn = Math.max(...glance.map(r=>(side?-1:1)*r.eyes[2]));
    console.log(gpu,id,side,'select error degrees',worst.toFixed(2),'glance',turn.toFixed(2));
    assert.ok(worst < 3,'lost camera');
    assert.ok(turn>1.32,'glance stops short');
    assert.ok(lens.every(r=>r.eyes[3]>r.eyes[2]),'parallel eyes');
  }
  await rd.cmd('screen result '+winner);
  await rd.step(2);
  const rows = await capture();
  assert.equal(await rd.read('game.panel'), 2);
  assert.equal(new Set(rows.map(r=>r[0])).size,1,'simulation advanced on result');
  const eyes = rows.map(r=>gaze(r,winner));
  const blink = eyes.filter(r=>r[5]>.8).length;
  const late = eyes.slice(128).map(error);
  const wrists = [2,3,4,5].map(i=>span(rows.slice(8,115).map(r=>r[13+16*winner+i])));
  console.log(gpu,id,winner,'blink frames',blink,'mean gaze error',late.reduce((a,b)=>a+b)/late.length,'wrist spans',wrists);
  assert.ok(blink>=2 && blink<12,'blink stuck or missing');
  assert.ok(Math.max(...wrists)>.12,'frozen celebration');
  assert.ok(late.reduce((a,b)=>a+b)/late.length<3,'lost winner focus');
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    await rd.load(resolve('build/cart-wgpu/carts/fighter_test.wasc'),gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
    await rd.step(60);
    for (let id=0; id<5; id++) await check(gpu,id,gpu==='gl'?0:1);
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
