// Under with-gpu-suite.mjs, check both sides of each mirror match at full reach.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function steps() {
  const rows = [];
  return f => {
    const t = rows.length;
    rows.push({state:f['sim.fstate'], pos:f['sim.pos'], pose:f['fighter.pair']});
    if (t === 116) return {stop:true, result:rows};
    const pad = {south:t===8, right:t===8};
    // Stagger inputs so each player advances against a stationary opponent.
    return {ports:[pad,{south:t===56,left:t===56}], hold:1};
  };
}

// Input reaches the pose two samples later, followed by the move's startup.
function check(rows, id, seat) {
  const base = seat*16, front = 12+2*seat, rear = 14-2*seat;
  const x = (row,n) => row.pose[base+n]*(1-2*seat);
  const y = (row,n) => row.pose[base+n+1];
  const start = 9+48*seat, startup = [15,16,12,15,14][id];
  const floor = y(rows[6],rear);
  const origin = rows[start], contact = start+startup+1;
  const travel = (rows[contact].pos[2*seat]-origin.pos[2*seat])*(1-2*seat)/1000;
  const label = `fighter ${id} seat ${seat}`;
  assert.ok(travel>.68 && travel<.73,label);
  assert.ok(y(rows[start+4],rear)>floor+.075,`${label} rear foot never steps`);
  for (let t=start; t<=start+Math.floor(.47*startup); t++) {
    assert.ok(Math.abs(x(rows[t],front)-x(origin,front))<.004,`${label} takeoff slide at ${t}`);
  }
  for (let t=contact; t<contact+3; t++) {
    const row = rows[t];
    assert.equal(row.state[seat],7,label);
    const hop = id===2 || id===3;
    const knee = id===1 || id===2;
    const offset = x(row,front)-row.pos[2*seat]*(1-2*seat)/1000;
    if (hop) assert.ok(y(row,rear)>floor+.32,`${label} hop`);
    else assert.ok(Math.abs(y(row,rear)-floor)<.003,`${label} support`);
    if (knee) {
      // The pose probe exposes the right knee, the lead knee on seat zero.
      if (!seat) {
        assert.ok(y(row,10)>.8 && y(row,10)<1.45,`${label} knee height`);
        assert.ok(x(row,10)-x(row,front)>.1,`${label} shin not tucked`);
      }
      assert.ok(offset<.55,`${label} knee folded`);
    } else {
      assert.ok(y(row,front)>.8 && y(row,front)<1.45,`${label} contact height`);
      assert.ok(offset>.82,`${label} reach`);
    }
  }
  // The second attack connects, extending the pose through hitstop.
  const end = rows.findIndex((row,t) => t>contact && row.state[seat]!==7);
  assert.ok(end>contact+15,label);
  for (let t=end-1; t<end+3; t++) for (const ankle of [front,rear]) {
    assert.ok(Math.abs(x(rows[t],ankle)-x(origin,ankle)-travel)<.004,`${label} landing slide at ${t}`);
    assert.ok(Math.abs(y(rows[t],ankle)-floor)<.004,`${label} landing height at ${t}`);
  }
}

const rd = romdev({session:'fighter-steps-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      await rd.step(175);
      const {result} = await rd.policy(steps,{fields:['sim.fstate','sim.pos','fighter.pair'],every:1,maxFrames:118});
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
