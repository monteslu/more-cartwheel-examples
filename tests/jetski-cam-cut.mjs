// A race start never shows the camera under the sea. Race to the next course by the real flow through romdev on the cart: a race, the finish, the results page's own accept, the next course's first frames.
// Counts the frames whose drawn camera is under the water. Control: cam_cut 0, the camera drawn between a zeroed place and its first, must show it.
//   node tests/jetski-cam-cut.mjs [--gl]
import { join } from 'node:path';
import { client, ROOT } from './lib/jetski-romdev.mjs';
const {tool:call,cmd,rd,bye,load}=client('jetski-cam');
await load(join(ROOT,'build/cart-wgpu/carts/jetski.wasc'),process.argv.includes('--gl')?'gl':'webgpu');
await call('frame', { op: 'step', frames: 20 });
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
async function nextRaces(cut) {
  await cmd(`sw cam_cut ${cut}`); await cmd('mode 0'); await cmd('course 0'); await cmd('race');
  const seen = [];
  for (let k = 0; k < 4; k++) {
    await call('frame', { op: 'step', frames: 90 });
    await cmd('finish');
    await call('frame', { op: 'step', frames: 300 }); // the finish shows for 4.5 s, then the results
    const before = +(await rd('cam.drawn_under')), lv0 = +(await rd('race.level'));
    // Keep the frame-by-frame checks on the host. Stop on the first
    // course change so we still catch a camera flying in from far away.
    await call('input',{op:'sequence',
      steps:Array.from({length:12},()=>[
        {input:{ports:[{south:true}]},frames:3},
        {input:{ports:[{}]},frames:12}
      ]).flat(),
      stopWhen:{field:'race.level',atLeast:lv0+1,every:1}});
    if(+(await rd('race.state'))!==1)
      await call('frame',{op:'step',frames:240,stopWhen:{field:'race.state',equals:1,every:6}});
    const g=+(await rd('race.state'))===1 ? await gap() : -1;
    await call('frame', { op: 'step', frames: 6 });
    seen.push({ level: +(await rd('race.level')), state: +(await rd('race.state')), under: +(await rd('cam.drawn_under')) - before, gap: +g.toFixed(1) });
  }
  return seen;
}
const gap = async () => { const p = await rd('p0.pos'), q = await rd('cam.pos'); return Math.hypot(p[0] - q[0], p[2] - q[2]); };
// The attract camera follows a rider away from the starting grid. A
// flight back through the course can spend the countdown inside a ramp.
await cmd('craft 1');
async function fromTitle(course,cut) {
  await cmd('sw cam_cut '+cut);
  await cmd('course '+course);
  await call('frame',{op:'step',frames:20});
  await cmd('race');
  const gaps=[];
  for (const frames of [2,4,6]) {
    await call('frame',{op:'step',frames});
    gaps.push(+(await gap()).toFixed(2));
  }
  return gaps;
}
const flyIn = await fromTitle(0,0);
check('control: title fly-in starts far from the grid',flyIn.some(d=>d>20),flyIn);
for(let course=0;course<5;course++) {
  const gaps=await fromTitle(course,1);
  check('title to grid on course '+course,gaps.every(d=>d>=2 && d<=6),gaps);
  if(course===0) await call('frame',{op:'screenshot',path:join(ROOT,'out/atoll-grid.png')});
}
await cmd('craft 0');
const on = await nextRaces(1);
check('from one race to the next, no frame under the sea', on.every((s) => s.under === 0) && new Set(on.map((s) => s.level)).size >= 3, JSON.stringify(on));
const off = await nextRaces(0);
console.log('     control, per race:', JSON.stringify(off));
await cmd('sw cam_cut 1');
await cmd('race'); await call('frame', { op: 'step', frames: 90 }); await cmd('course 1');
const a = +(await rd('cam.drawn_under')); await cmd('race'); await call('frame', { op: 'step', frames: 2 });
const b = +(await rd('cam.drawn_under')); await cmd('sw cam_cut 0'); await cmd('course 0'); await cmd('race'); await call('frame', { op: 'step', frames: 90 }); await cmd('course 1');
const c = +(await rd('cam.drawn_under')); await cmd('race'); await call('frame', { op: 'step', frames: 2 }); const d = +(await rd('cam.drawn_under'));
check('the debug path too', b - a === 0, `${b - a} frames`);
check('in the flow the camera starts behind the craft', on.every((x) => x.gap >= 0 && x.gap < 15), on.map((x) => x.gap).join(' ') + ' m');
check('control: cam_cut 0 flies in from where it was', off.some((x) => x.gap > 50), off.map((x) => x.gap).join(' ') + ' m');
// the picture itself: no frame of that path is mostly water colour with no sky
await cmd('sw cam_cut 1'); await cmd('course 0'); await cmd('race'); await call('frame', { op: 'step', frames: 90 }); await cmd('course 1'); await cmd('race');
await call('frame', { op: 'stepAndShot', frames: 2, path: join(ROOT, 'out/cam-cut.png') });
check('control: cam_cut 0 is under the sea on one or the other', off.some((s) => s.under > 0) || d - c > 0, `flow ${off.map((s) => s.under).join(' ')}, debug path ${d - c}`);
await bye(fail ? 1 : 0);
