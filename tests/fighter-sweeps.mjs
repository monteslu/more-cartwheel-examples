// Under with-gpu-suite.mjs, check both sides of each mirror match at full reach.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function sweeps() {
  const rows = [];
  return f => {
    const t = rows.length;
    rows.push({state:f['sim.fstate'], pos:f['sim.pos'], pose:f['fighter.pair']});
    if (t === 102) return {stop:true, result:rows};
    const pad = {south:t===8, down:t===8};
    // Stagger inputs so two long sweeps cannot trade knockdowns at spawn.
    return {ports:[pad,{south:t===56,down:t===56}], hold:1};
  };
}

// Input reaches the pose two samples later, followed by the move's startup.
function check(rows, id, seat) {
  const base = seat*16, front = 12+2*seat, rear = 14-2*seat;
  const x = (row,n) => (row.pose[base+n]-row.pos[2*seat]/1000)*(1-2*seat);
  const first = 10+48*seat+[9,11,8,9,9][id];
  const floor = rows[6].pose[base+rear+1];
  for (const [t,row] of rows.entries()) {
    const label = `fighter ${id} seat ${seat} frame ${t}`;
    const y = row.pose[base+front+1];
    assert.ok(Math.abs(x(row,rear)-x(rows[6],rear))<.003,`${label} support drift`);
    assert.ok(Math.abs(row.pose[base+rear+1]-floor)<.003,`${label} support height`);
    assert.ok(y>=floor-.003,`${label} below floor`);
    if (t>=first && t<first+3) {
      assert.equal(row.state[seat],7,label);
      assert.ok(y>.12 && y<.23,`${label} ankle height ${y}`);
      assert.ok(x(row,front)>.96,`${label} short reach ${x(row,front)}`);
    }
    if (t>=50+48*seat) {
      assert.ok(Math.abs(x(row,front)-x(rows[6],front))<.003,`${label} return to guard`);
      assert.ok(Math.abs(y-floor)<.003,label);
    }
  }
}

const rd = romdev({session:'fighter-sweeps-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      await rd.step(175);
      const {result} = await rd.policy(sweeps,{fields:['sim.fstate','sim.pos','fighter.pair'],every:1,maxFrames:104});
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
