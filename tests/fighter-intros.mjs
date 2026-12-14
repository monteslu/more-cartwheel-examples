// Run under with-gpu-suite.mjs.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function opening() {
  const rows = [];
  return f => {
    rows.push([f['sim.fstate'][0],...f['fighter.pair']]);
    if (rows.length === 112) return {stop:true,result:rows};
    return {ports:[{},{}],hold:1};
  };
}

// Sample the rendered skeleton across the countdown and into idle.
// Joint indices stay anatomical when the camera-side hand changes.
function check(rows,id,seat) {
  const label = 'fighter '+id+' seat '+seat;
  const pose = rows.map(row=>row.slice(1+16*seat,17+16*seat));
  const hand = 2+2*seat, rear = 4-2*seat;
  const reach = t => (pose[t][hand]-pose[t][8])*(1-2*seat);
  const bell = rows.findIndex(row=>row[0]===1);
  assert.ok(bell>=98 && bell<=101,label+' countdown');
  for (let i=8;i<pose.length;i++) {
    for (let j=12;j<16;j++)
      assert.ok(Math.abs(pose[i][j]-pose[8][j])<.003,label+' foot moved at '+i);
    if (i>=bell-5) for (let j=2;j<6;j++)
      assert.ok(Math.abs(pose[i][j]-pose[i-1][j])<.035,label+' guard snap at '+i);
  }
  switch(id) {
  case 0:
    assert.ok(pose[24][1]+.1<pose[50][1] && pose[24][hand+1]+.5<pose[50][hand+1],label+' bow');
    break;
  case 1:
    assert.ok(pose[24][9]>pose[50][9]+.07 && pose[24][rear+1]>pose[12][rear+1]+.25,label+' stretch');
    break;
  case 2:
    assert.ok(Math.min(reach(28),reach(49))>reach(38)+.05,label+' double feint');
    break;
  case 3:
    assert.ok(pose[24][hand+1]>pose[24][1]+.15 && pose[50][hand+1]<pose[50][1],label+' palm sweep');
    break;
  case 4:
    assert.ok(pose[24][hand+1]>pose[24][rear+1]+.15 && pose[50][rear+1]>pose[50][hand+1]+.25,label+' wave');
    break;
  }
}

const rd = romdev({session:'fighter-intros-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      const {result} = await rd.policy(opening,{fields:['sim.fstate','fighter.pair'],every:1,maxFrames:115});
      for (const seat of [0,1]) check(result,id,seat);
      console.log(gpu,id,await rd.read("sim.hash"));
      assert.equal(await rd.read('cw.three.undrawn'),0);
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
