// Run under with-gpu-suite.mjs. Follow the rendered eye axes and both
// wrists while the panel clock runs and the completed fight stays frozen.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';
const rd = romdev({ session: 'portraits-' + process.pid });

function sample() {
  const rows = [];
  return f => {
    rows.push([f['sim.hash'], ...f['fighter.gaze'], ...f['fighter.pair'], ...f['fighter.rival'], ...f['fighter.expression']]);
    if (rows.length === 298) return { stop: true, result: rows };
    return { ports: [{}, {}], hold: 1 };
  };
}
const fields = ['sim.hash', 'fighter.gaze', 'fighter.pair', 'fighter.rival', 'fighter.expression'];
async function capture() {
  const {result} = await rd.policy(sample, {fields, every: 1, maxFrames: 302});
  assert.equal(result.length, 298);
  for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(+(await rd.read(key)), 0);
  return result;
}
const gaze = (r, seat) => r.slice(1+6*seat, 7+6*seat);
const error = eyes => Math.acos(Math.min(1,eyes[0],eyes[1]))*180/Math.PI;
const span = values => Math.max(...values)-Math.min(...values);

// Read back the actual morph weights on the winning face. A generic
// smile on the same timer for everyone would pass the wrist and gaze checks.
function checkExpression(rows, id, seat) {
  const samples = rows.map(r=>r.slice(49+6*seat,55+6*seat));
  assert.ok(samples.every(r=>r.length===6 && r.every(v=>v>=0 && v<=1)));
  const [smile,brow,pinch,squint,jaw,shout] = [0,1,2,3,4,5].map(i=>samples.map(r=>r[i]));
  const peak = (channel,a,b)=>Math.max(...channel.slice(a,b));
  const label = 'winner '+id+' seat '+seat;
  assert.ok(peak(jaw,110,298)<.02 && peak(squint,110,298)<.2,label+' never relaxes');
  switch (id) {
    case 0:
      assert.ok(peak(shout,24,46)>.42 && smile[36]<.3 && smile[90]>.72,label+' punch then grin');
      break;
    case 1:
      assert.ok(peak(pinch,32,64)>.4 && peak(jaw,16,72)<.04 && smile[100]>.3,label+' flex');
      break;
    case 2:
      assert.ok(peak(brow,32,56)>.73 && brow[90]<.35,label+' palm flourish');
      break;
    case 3:
      assert.ok(peak(squint,28,58)>.57 && smile[58]<.2 && smile[112]>.48,label+' bow');
      break;
    case 4:
      assert.ok(peak(jaw,14,29)>.36 && jaw[37]<.14 && peak(jaw,44,60)>.52,label+' two laughs');
      break;
  }
}

async function check(gpu, id, winner, other = id) {
  await rd.cmd('screen select '+id+' '+other+' 0');
  const select = await capture();
  assert.equal(await rd.read('game.panel'), 0);
  for (let side=0; side<2; side++) {
    // Keep a whole cycle after warmup. Tempo in seat two starts mid-glance.
    const def = side ? other : id;
    const rows = select.map((r,t)=>({
      beat:(t+71*side+29*def)%278, hands:r.slice(15+16*side,19+16*side), eyes:gaze(r,side), rival:error(r.slice(45+side*2))
    })).slice(20);
    // Both portraits should move at least one wrist a hand length during
    // the challenge itself, before the body turns toward the other seat.
    const challenge = rows.filter(r=>r.beat>=15 && r.beat<=145);
    const reach = Math.max(...[0,1,2,3].map(i=>span(challenge.map(r=>r.hands[i]))));
    assert.ok(reach>.15, `fighter ${def} seat ${side} barely gestures (${reach} m)`);
    const lens = rows.filter(r=>r.beat<145 || r.beat>260);
    const glance = rows.filter(r=>r.beat>=188 && r.beat<=204);
    const worst = Math.max(...lens.map(r=>error(r.eyes)));
    const turn = Math.max(...glance.map(r=>(side?-1:1)*r.eyes[2]));
    const held = glance.filter(r=>r.beat>=191 && r.beat<=201);
    const miss = Math.max(...held.map(r=>r.rival));
    const travel = Math.max(...rows.flatMap(({eyes:e})=>[Math.abs(e[2]-e[4]),Math.abs(e[3]-e[4])]));
    console.log(gpu,id,other,side,'camera',worst.toFixed(2),'glance',turn.toFixed(2),'rival',miss.toFixed(2),'travel',travel.toFixed(3));
    assert.equal(held.length,11);
    assert.ok(miss<4,'lost opponent during held glance');
    assert.ok(travel<.40,'eyes pinned at the corners');
    assert.ok(worst < 3,'lost camera');
    assert.ok(turn>1.32,'glance stops short');
    assert.ok(lens.every(r=>r.eyes[3]>r.eyes[2]),'parallel eyes');
  }
  if (other !== id) return;
  await rd.cmd('screen result '+winner);
  await rd.step(2);
  const rows = await capture();
  assert.equal(await rd.read('game.panel'), 2);
  assert.equal(new Set(rows.map(r=>r[0])).size,1,'simulation advanced on result');
  checkExpression(rows,id,winner);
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
    const loaded = await rd.load(resolve('build/cart-wgpu/carts/fighter_test.wasc'),gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) await check(gpu,id,gpu==='gl'?0:1);
    for (const [a,b] of [[1,2],[4,3]]) await check(gpu,a,null,b);
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
