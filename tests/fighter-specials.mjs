// Run under with-gpu-suite.mjs after building fighter_test. Check the
// skinned joints against the attack clock, including the release frame.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';

const cart = resolve(process.env.FIGHTER_CART || 'build/cart-wgpu/carts/fighter_test.wasc');
const rd = romdev({ session: 'fighter-specials-' + process.pid });
const cases = [
  ['Fireball',0,'236','west',11,15],
  ['Beam',0,'236236','west',14,21],
  ['Sonic Blade',3,'46','west',11,13],
  ['Wide Beam',3,'236236','west',14,15],
  ['Headbutt',1,'623','west',13,6],
  ['Shoulder',1,'236','south',12,17],
  ['Orb',3,'236','west',13,19],
  ['Knee',2,'623','south',12,6],
  ['Flip',3,'28','south',12,7],
  ['Leap',2,'214','west',13,17],
  ['Flurry',2,'236236','west',14,8],
  ['Toe Snap',4,'236','south',11,8],
  ['Split Drop',4,'214','west',12,11],
  ['Floor Spin',4,'214','south',13,13],
  ['Windmill',4,'236236','west',14,9],
  ['Spin',0,'214','south',13,13],
];

function perform(motion,button) {
  const rows = [];
  return fields => {
    const f = rows.length;
    const [slot,tick] = fields['fighter.move'];
    const x = fields['sim.pos'][0]/1000;
    const joints = [...fields['fighter.pose'],...fields['fighter.feet']].map((v,i)=>i%2 ? v : v-x);
    rows.push([slot,tick,...joints,x,...fields['fighter.soles']]);
    if (f === (motion.length === 6 ? 105 : 62)) return {stop:true,result:rows};
    const j = Math.floor(f/2), d = motion[j];
    return {ports:[{left:'14'.includes(d),right:'36'.includes(d),down:'123'.includes(d),
      up:d==='8',[button]:j===motion.length-1},{}],hold:1};
  };
}

function check(name,rows,slot,first,hero) {
  const active = rows.filter(r=>r[0]===slot);
  const at = t => active.find(r=>r[1]===t)?.slice(2);
  assert.ok(at(first),name);
  // Paired x,y values relative to the player centre line and the mat.
  const [headX,,frontX,frontY,backX,backY,chestX,chestY,,,kneeX,kneeY,footX,footY] = at(first);
  const planted = (from,to) => {
    for (const i of [12,14]) for (let t=from; t<=to; t++) {
      assert.ok(Math.abs(at(t)[i]-at(from)[i]) < .006 && at(t)[i+1] < .09,name+' slipped at '+t);
    }
  };
  const support = (i,from,to) => {
    const world = t => at(t)[i]+at(t)[16];
    for (let t=from; t<=to; t++) {
      assert.ok(Math.abs(world(t)-world(from)) < .006 && at(t)[i+1] < .09,name+' slipped at '+t);
    }
  };
  switch (name) {
    // The shot appears at (.70, 1.05). Check the delivering wrist,
    // the counterweight and the follow-through, not only the slot.
    case 'Fireball':
      assert.ok(at(7)[4] < 0 && frontX < .38 && Math.abs(backX-.70) < .11);
      assert.ok(Math.abs(backY-1.05) < .07 && at(21)[4] < backX-.09);
      planted(7,24);
      break;
    case 'Beam':
      assert.ok(at(10)[3] < .94 && at(10)[5] < .94);
      for (const i of [2,4]) {
        assert.ok(Math.abs(at(first)[i]-.70) < .10 && Math.abs(at(first)[i+1]-1.05) < .07);
        assert.ok(at(30)[i] < at(first)[i]-.09);
      }
      planted(10,33);
      break;
    case 'Sonic Blade':
      assert.ok(at(6)[3] > 1.5 && at(18)[3] < .9 && backX < -.30);
      assert.ok(Math.abs(frontX-.70) < .10 && Math.abs(frontY-1.05) < .07);
      planted(6,22);
      break;
    case 'Wide Beam':
      assert.ok(Math.abs(frontX-.70) < .13 && Math.abs(backX-.70) < .13);
      assert.ok(frontY-backY > .38 && Math.abs((frontY+backY)*.5-1.05) < .07);
      assert.ok(at(24)[3]-at(24)[5] > .77);
      planted(8,25);
      break;
    case 'Headbutt':
      assert.ok(headX > .48 && headX > frontX+.25 && headX > backX+.25);
      planted(6,14);
      break;
    case 'Shoulder':
      assert.ok(chestX > .23 && chestY < 1.2 && backX < -.15);
      assert.ok(at(17)[15] > .18 && at(24)[13] > .18 && at(24)[15] < .09);
      break;
    case 'Orb':
      // spawn_proj places the centre 70 cm ahead at a height of 105 cm.
      assert.ok(Math.abs(frontX-.7) < .12 && Math.abs(backX-.7) < .12);
      assert.ok(frontY < 1.05 && backY > 1.05 && backY-frontY > .12);
      planted(19,27);
      break;
    case 'Knee':
      assert.ok(kneeX > .35 && kneeY > 1 && kneeY > footY+.30 && at(11)[11] > kneeY+.24);
      break;
    case 'Flip':
      assert.ok(footX > .7 && footY > .8 && at(14)[13] > 1.85);
      assert.ok(at(17)[1] < at(17)[9]-.4 && at(30)[13] < .10 && at(30)[15] < .10);
      break;
    case 'Leap':
      support(12,1,5);
      support(14,1,3);
      assert.ok(at(12)[11] > 1.2 && at(12)[12] < .4);
      for (let t=17; t<=20; ++t) assert.ok(at(t)[12] > .8 && at(t)[13] > .90);
      assert.ok(at(24)[15] < .09 && at(24)[13] > .20);
      planted(26,35);
      break;
    case 'Flurry':
      // Every four ticks the other wrist must extend past the guard.
      for (const t of [8,12,16,20,24]) {
        const i = t%8 ? 4 : 2, j = 6-i;
        assert.ok(at(t)[i] > .72 && at(t)[i] > at(t)[j]+.33,name+' at '+t);
        assert.ok(at(t)[i+1] > .5 && at(t)[i+1] < 1.6);
      }
      assert.ok(at(12)[5] < at(8)[3]-.25 && at(24)[3] > at(20)[5]+.10);
      // A support foot stays fixed in stage space as the body moves.
      for (const [i,from,to] of [[14,6,10],[12,12,17],[14,18,21],[12,24,30]]) {
        support(i,from,to);
      }
      break;
    case 'Toe Snap':
      assert.ok(at(4)[11] > at(4)[13] && footX>.78 && footY>1.4 && at(11)[13]>footY+.04);
      for (let t=8;t<=11;t++) assert.ok(Math.abs(at(t)[20])<.006,'lost rear toe support');
      break;
    case 'Split Drop':
      for (let t=11;t<=14;t++) {
        const pose = at(t);
        assert.ok(pose[12]-pose[14]>1.65 && pose[9]<.19 && pose[2]>.72 && pose[3]<.52);
      }
      break;
    case 'Floor Spin':
      assert.ok(footX>.8 && at(21)[14]>.8 && Math.abs(at(17)[12])<.2);
      for (let t=13;t<=23;t++) assert.ok(at(t)[9]<.25 && at(t)[13]<.18 && at(t)[15]<.18);
      break;
    case 'Windmill':
      // Every half turn brings the other foot through at shoulder level.
      for (let t=9;t<=34;t+=5) {
        const pose = at(t), lead = (t-9)%10 ? 14 : 12;
        assert.ok(pose[lead]>.82 && pose[lead+1]>.7 && pose[1]<.2 && pose[7]<.3);
      }
      break;
    case 'Spin':
      assert.ok(footX > .70 && at(15)[12] < -.45 && at(18)[12] > .70);
      for (let t=24; t<=33; t++) assert.ok(at(t)[12] > 0,'spin reversed in recovery');
      break;
  }
  for (const r of active) assert.ok(r[15] > .045 && r[17] > .045,name+' below mat at '+r[1]);
  if (hero===4) for (const r of active) {
    // Probe the heel and toe edges of both shoes including the recovery.
    const clearance = Math.min(...r.slice(19,23));
    assert.ok(clearance>-.003,name+' shoe below mat at '+r[1]+': '+clearance);
  }
  console.log(name,'passed');
}
try {
  for (const gpu of process.argv.slice(2).length ? process.argv.slice(2) : ['gl','webgpu']) {
    await rd.load(cart,gpu,{firstCommand:'env FIGHTER_TRAINING=1 FIGHTER_NOHUD=1',deterministicSeed:1,deterministicStepMs:1000/60});
    await rd.step(60);
    for (const [name,p,motion,button,slot,first] of cases) {
      await rd.cmd('match 0 '+p+' 0');
      await rd.step(175);
      if (name === 'Sonic Blade') await rd.seq([[{left:true},37]]);
      if (name === 'Flip') await rd.seq([[{down:true},37]]);
      const {result} = await rd.policy(perform,{fields:['fighter.move','fighter.pose','fighter.feet','sim.pos','fighter.soles'],every:1,maxFrames:108},motion,button);
      check(name,result,slot,first,p);
      for (const key of ['cw.three.undrawn','cw.three.missing']) assert.equal(+await rd.read(key),0);
    }
  }
} catch (err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
