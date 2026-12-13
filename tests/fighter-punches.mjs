// Under with-gpu-suite.mjs, check both sides of each mirror match at full reach.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function punches() {
  const rows = [];
  return f => {
    const t = rows.length;
    rows.push({state:f['sim.fstate'], pos:f['sim.pos'], pose:f['fighter.pair']});
    if (t === 106) return {stop:true, result:rows};
    const pad = {west:t===8 || t===40 || t===72, down:t===8, up:t===72};
    return {ports:[pad,pad], hold:1};
  };
}

// Input reaches the pose two samples later, followed by the move's startup.
const moves = [
  {slot:'2P', input:8,  startup:[5,6,4,5,4], active:2, min:0, max:.45},
  {slot:'5P', input:40, startup:[4,5,3,4,4], active:2, min:.9, max:1.35},
  {slot:'8P', input:72, startup:[6,8,5,6,6], active:3, min:1.15, max:1.65},
];
function check(rows, id, seat) {
  const base = seat*16;
  const x = (row,n) => (row.pose[base+n]-row.pos[2*seat]/1000)*(1-2*seat);
  for (const move of moves) {
    const first = move.input+2+move.startup[id];
    const wrist = move.slot==='8P' ? 4-2*seat : 2+2*seat;
    for (let t=first; t<first+move.active; t++) {
      const row = rows[t], y = row.pose[base+wrist+1];
      const label = `fighter ${id} seat ${seat} ${move.slot} frame ${t}`;
      assert.equal(row.state[seat],7,label);
      assert.ok(y>=move.min && y<=move.max,`${label} wrist height ${y}`);
      assert.ok(x(row,wrist)>.61,`${label} short reach`);
    }
  }
  for (const row of rows) for (const ankle of [12,14]) {
    assert.ok(Math.abs(x(row,ankle)-x(rows[6],ankle))<.003,`fighter ${id} seat ${seat} ankle drift`);
  }
}

const rd = romdev({session:'fighter-punches-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      await rd.step(175);
      const {result} = await rd.policy(punches,{fields:['sim.fstate','sim.pos','fighter.pair'],every:1,maxFrames:110});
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
