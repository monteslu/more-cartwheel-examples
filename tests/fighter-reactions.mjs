// Run under with-gpu-suite.mjs. Bolt strikes Mara high, mid and low.
// Sample world-space ankles through hitstop and the pushback that follows.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

function strike(level) {
  const rows = [];
  return f => {
    const t = rows.length;
    const p = f['fighter.pair'].slice(16);
    rows.push({ state:f['sim.fstate'][1], x:f['sim.pos'][2], head:p[0], hip:p[9],
      wristY:f['fighter.pair'][level===0 ? 5 : 3],
      rear:p[12], rearY:p[13], lead:p[14], leadY:p[15] });
    if (t === 48) return { stop:true, result:rows };
    return { ports:[{west:t===10, up:t===10 && level===0, down:t===10 && level===2},{}], hold:1 };
  };
}

const rd = romdev({session:'fighter-reactions-'+process.pid});
try {
  for (const gpu of process.argv.length > 2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc'),gpu,
      {wgpu:gpu==='webgpu',firstCommand:'env FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(60);
    for (let level=0; level<3; level++) {
      await rd.cmd('match 0 0 3');
      await rd.step(175);
      await rd.seq([[{right:true},48,{left:true}],[{right:true},30],[{},6]]);
      const {result:rows} = await rd.policy(strike,{fields:['sim.fstate','sim.pos','fighter.pair'],every:1,maxFrames:51},level);
      const hit = rows.findIndex(r=>r.state===9);
      const before = rows[hit-1];
      assert.ok(hit>10 && before.state===1);
      const [bottom,top] = [[1.15,1.65],[.9,1.35],[0,.45]][level];
      assert.ok(rows[hit].wristY>=bottom && rows[hit].wristY<=top,'close punch height '+rows[hit].wristY);
      const step = rows.findIndex((r,i)=>i>hit && r.x>before.x);
      assert.ok(step-hit>=6);
      const drift = Math.max(...rows.slice(hit,step).flatMap(r=>[Math.abs(r.rear-before.rear),Math.abs(r.lead-before.lead)]));
      assert.ok(drift<.003,'ankle drift during hitstop '+drift);
      const contact = rows[step-1];
      if (level===0) assert.ok(contact.head>before.head+.13,'high recoil');
      if (level===1) assert.ok(contact.head<before.head-.09,'body fold');
      if (level===2) assert.ok(contact.hip<before.hip-.11,'low buckle');
      for (const r of rows.slice(step,step+4)) assert.ok(Math.abs(r.lead-before.lead)<.004,'lead foot slid');
      assert.ok(rows[step+1].rearY>before.rearY+.045 && rows[step+6].leadY>before.leadY+.034,'missing catch step');
      assert.ok(rows.slice(step,step+10).every(r=>Math.min(r.rearY,r.leadY)<.08),'no planted boot');
      assert.equal(rows.at(-1).state,1);
      for (const field of ['cw.three.undrawn','cw.three.missing']) assert.equal(+(await rd.read(field)),0);
      console.log(gpu,level,'hitstop drift mm',(1000*drift).toFixed(2),'hash',await rd.read('sim.hash'));
    }
    await rd.cmd('match 0 0 3');
    await rd.step(175);
    await rd.seq([[{right:true},48,{left:true}],[{right:true},30],[{},6]]);
    const start = await rd.read('sim.pos');
    await rd.seq([[{north:true},1,{north:true}],[{},9]]);
    assert.deepEqual(await rd.read('sim.fstate'),[9,9],'throw escape');
    await rd.step(24);
    const end = await rd.read('sim.pos');
    assert.ok(end[0]<start[0] && end[2]>start[2],'escape should separate both fighters');
    console.log(gpu,'throw escape',start,end);

  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
