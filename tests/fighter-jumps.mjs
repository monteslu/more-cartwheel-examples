// Under with-gpu-suite.mjs, check both sides of each mirror match through takeoff, contact and recovery.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function jumps() {
  const rows = [];
  return f => {
    const t = rows.length;
    rows.push({state:f['sim.fstate'], pos:f['sim.pos'], pose:f['fighter.pair']});
    if (t === 116) return {stop:true, result:rows};
    const pad = {up:t===8 || t===61};
    return {ports:[{...pad,west:t===71},{...pad,south:t===71}], hold:1};
  };
}

function check(rows, id, seat) {
  const base = 16*seat, side = 1-2*seat;
  const label = 'fighter '+id+' seat '+seat;
  const x = (t,j) => side*(rows[t].pose[base+j]-rows[t].pos[seat*2]/1000);
  const y = (t,j) => rows[t].pose[base+j+1]-rows[t].pos[seat*2+1]/1000;
  const landing = rows.findIndex(r => r.state[seat]===18);
  assert.ok(landing>40 && landing<52,label+' missing landing');
  assert.equal(rows[landing-1].state[seat],6);
  for (const j of [12,14]) {
    const planted = (t,limit) => {
      assert.ok(Math.abs(x(t,j)-x(8,j))<limit,label+' shoe slides at '+t);
      assert.ok(Math.abs(y(t,j)-y(8,j))<.004,label+' shoe lifts at '+t);
    };
    for (let t=9; t<=12; t++) planted(t,.004);
    for (let t=landing; t<landing+8; t++) planted(t,.01);
    assert.ok(Math.abs(x(landing-1,j)-x(8,j))<.055,label+' late stance opening');
  }

  // Second jump. The left fighter punches, the right fighter kicks.
  // Check the eight active ticks in body space, removing jump travel.
  const first = seat ? 80 : 77, limb = seat ? 14 : 2;
  for (let t=first; t<first+8; t++) {
    assert.equal(rows[t].state[seat],7,label);
    assert.ok(x(t,limb)>(seat ? .70 : .59),label+' short reach at '+t);
  }
  assert.ok(y(first,limb)-y(first+7,limb)>.05,label+' frozen strike');
  assert.equal(rows.at(-1).state[seat],1,label+' failed to return to guard');
}

const rd = romdev({session:'fighter-jumps-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      await rd.step(175);
      const {result} = await rd.policy(jumps,{fields:['sim.fstate','sim.pos','fighter.pair'],every:1,maxFrames:118});
      for (const seat of [0,1]) check(result,id,seat);
      assert.equal(await rd.read('cw.three.undrawn'),0);
      console.log(gpu,id,await rd.read('sim.hash'));
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
