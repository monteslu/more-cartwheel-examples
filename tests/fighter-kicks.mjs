// Under with-gpu-suite.mjs, check both sides of each mirror match entering and leaving a standing kick.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function kicks() {
  const rows = [];
  return f => {
    const t = rows.length;
    rows.push({state:f['sim.fstate'], pose:f['fighter.pair'], move:f['fighter.move']});
    if (t === 170) return {stop:true, result:rows};
    if (t >= 106) {
      const back = t < 122, south = t === 128;
      return {ports:[{left:back,south},{right:back,south}], hold:1};
    }
    const pad = {south:t===8 || t===55, up:t===55};
    return {ports:[pad,pad], hold:1};
  };
}

// Match both boundaries against the adjacent moving guard. Positions
// are stage metres, with the joint order reversed for the right seat.
function check(rows, id, seat, move) {
  const name = 'fighter '+id+' seat '+seat+' move '+move;
  const start = rows.findIndex(r => r.move[0] === move);
  const end = rows.findLastIndex(r => r.move[0] === move);
  assert.ok(start > 0 && end > start && end+1 < rows.length, name);
  const offset = 16*seat;
  const lead = seat ? 14 : 12, rear = seat ? 12 : 14;
  const distance = (a,b,j) => {
    const i = offset+j, p = rows[a].pose, q = rows[b].pose;
    return Math.hypot(p[i]-q[i], p[i+1]-q[i+1]);
  };
  for (const t of [start, end+1]) {
    for (const j of [0,2,4,6,8])
      assert.ok(distance(t,t-1,j)<.035, name+' snapped joint '+j+' at '+t);
    assert.ok(distance(t,t-1,lead)<.003, name+' lead foot slipped');
  }
  let height = 0;
  for (let t=start; t<=end; t++) {
    assert.equal(rows[t].state[seat],7,name);
    assert.ok(distance(t,start-1,rear)<.003, name+' support foot moved at '+t);
    height = Math.max(height, rows[t].pose[offset+lead+1]);
  }
  assert.ok(height > (move===4 ? .68 : 1.06),name+' lost extension');
}

const rd = romdev({session:'fighter-kicks-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let id=0; id<5; id++) {
      await rd.cmd(`match 0 ${id} ${id}`);
      await rd.step(175);
      const {result} = await rd.policy(kicks,{fields:['sim.fstate','fighter.pair','fighter.move'],every:1,maxFrames:175});
      const standing = result.slice(0,106);
      for (const seat of [0,1]) for (const move of [4,5]) check(standing,id,seat,move);

      // Interrupt the final shuffle with a kick. Rejoin the moving
      // guard without teleporting either ankle on the first idle tick.
      const end = result.findLastIndex(r => r.move[0]===4);
      assert.ok(end>128 && end+1<result.length);
      for (const j of [12,14,28,30]) {
        const a = result[end].pose, b = result[end+1].pose;
        assert.ok(Math.hypot(a[j]-b[j],a[j+1]-b[j+1])<.003,'shuffle recovery '+id+' ankle '+j);
      }
      assert.equal(await rd.read('cw.three.undrawn'),0);
      console.log(gpu,id,await rd.read('sim.hash'));
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
