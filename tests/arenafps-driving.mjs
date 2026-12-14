// Run under with-gpu-suite.mjs. The fixture walks the pad player up to
// a door. Entering, driving and getting out all use real controller input.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { romdev } from './lib/romdev.mjs';

const cart = fileURLToPath(new URL('../build/cart-wgpu/carts/arenafps_auto.wasc', import.meta.url));
const rd = romdev({session:'arena-driving-'+process.pid});
const use = {r3:true}, forward = {axes:{ly:-1}}, brake = {south:true};
const read = (i=0,h=0) => rd.cmd(`truck ${i} ${h}`);
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
async function match(map,players,mode=0) {
  await rd.set({},{});
  assert.equal((await rd.cmd(`match ${map} ${mode} 0 ${players}`)).ok,true);
  await rd.step(20);
  assert.equal(await rd.read('game.arena'),map);
  assert.equal((await read()).driver,-1);
}
async function checkDraws() {
  for(const name of ['cw.three.undrawn','cw.three.missing']) assert.equal(await rd.read(name),0,name);
}
try {
  for(const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']){
    const loaded=await rd.load(cart,gpu,{wgpu:gpu==='webgpu',preferredSize:{width:960,height:540},
      deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(180);
    await match(3,1);
    // Farmlands pairs pickups and service trucks around a neutral rally buggy.
    const kinds=[];
    for(let i=0;i<5;i++) kinds.push((await read(i)).kind);
    assert.deepEqual(kinds,[0,0,2,1,1]);
    const at=await rd.cmd('truck 0 0 place');
    await rd.seq([[{},3],[use,3],[{},15]]);
    const start=await read();
    const lamps = (state, stop, reverse) =>
      assert.deepEqual([state.stopLit,state.reverseLit],[stop,reverse]);
    lamps(at,0,0);
    assert.equal(start.driver,start.seat);
    assert.equal(start.wheels,4);
    assert.equal(start.tyreParticles,0);
    await rd.seq([[forward,95]]);
    const run=await read();
    lamps(run,0,0);
    assert.ok(run.tyreParticles>0);
    console.log(gpu,'run',run);
    assert.ok(run.speed>6 && distance(at,run)>6 && run.gap<.05);
    await rd.seq([[{axes:{ly:-.7,lx:.8}},40]]);
    const turn=await read();
    assert.ok(turn.driverTick>run.driverTick && turn.wheelError<.001);
    assert.ok(Math.abs(turn.yaw-run.yaw)>.09,JSON.stringify(turn));
    await rd.seq([[brake,100]]);
    const stopped=await read();
    lamps(stopped,1,0);
    assert.equal(stopped.tyreParticles,0);
    assert.ok(Math.abs(stopped.speed)<.6);
    await checkDraws();
    await rd.seq([[{axes:{ly:1}},42]]);
    const reverse=await read();
    lamps(reverse,0,1);
    await checkDraws();
    assert.ok(reverse.speed < -2,JSON.stringify(reverse));
    await rd.seq([[brake,60],[use,2],[{},8]]);
    const exit=await read();
    lamps(exit,0,0);
    assert.ok(exit.driver===-1 && exit.gap>1.35 && exit.gap<3.2,JSON.stringify(exit));
    await checkDraws();
    for(const map of [1,0]){
      await match(map,2);
      const a=await rd.cmd('truck 0 0 place'), b=await rd.cmd('truck 1 1 place');
      await rd.seq([[{},4,{}],[use,2,use],[forward,48,brake]]);
      const first=await read(),second=await read(1,1);
      console.log(gpu,map,'split',first,second);
      assert.equal(first.driver,a.seat);
      assert.equal(first.tyreParticles,0);
      assert.equal(second.driver,b.seat);
      assert.notEqual(first.driver,second.driver);
      for(const t of [first,second]) assert.ok(t.driverTick>0 && t.wheelError<.001);
      assert.ok(distance(a,first)>.5 && distance(b,second)<.2);
      await rd.seq([[brake,50,brake],[use,2,{}],[{},4,{}]]);
      assert.equal((await read()).driver,-1);
      assert.equal((await read(1,1)).driver,b.seat);
      await checkDraws();
    }
    // Board the same truck. A human takes over from the CPU without
    // interrupting the driver, then keeps the seat through a driver exit.
    const change={north:true}, pulse={axes:{rt:1,rx:.49}};
    const speeds=[];
    for(const [map,kind] of [[3,0],[1,1],[0,2]]){
      await match(map,2);
      const a=await rd.cmd('truck 0 0 place'), b=await rd.cmd('truck 0 1 place');
      await rd.seq([[{},4,{}],[use,2,{}],[{},3,{}],[change,2,{}],[{},3,{}]]);
      const cpu=await read();
      assert.equal(cpu.kind,kind);
      assert.equal(cpu.cpu,1);
      await rd.seq([[{},2,use],[forward,45,pulse]]);
      const crew=await read(0,1);
      console.log(gpu,map,'crew',crew);
      speeds.push(crew.speed);
      assert.equal(crew.driver,a.seat);
      assert.equal(crew.gunner,b.seat);
      assert.equal(crew.cpu,0);
      assert.ok(distance(a,crew)>.5);
      // The player rides inside the bed in truck space, even on a slope.
      const [x,y,z]=crew.local;
      assert.ok(Math.abs(Math.hypot(x+1.59,z)-.60)<.01 && Math.abs(y-.94)<.01);
      assert.ok(crew.driverTick>cpu.driverTick && crew.wheelError<.001);
      assert.ok(crew.crewTick>cpu.crewTick && crew.handError<.01);
      await checkDraws();
      assert.ok(crew.pulses>=6 && Math.abs(crew.aim-cpu.aim)>.25);
      assert.ok(Math.abs(crew.yaw-crew.aim)<.001);
      await rd.seq([[brake,60,{}],[use,2,{}],[{},8,{}]]);
      const parked=await read();
      assert.equal(parked.driver,-1);
      assert.equal(parked.gunner,b.seat);
      await rd.seq([[{},2,change],[{},12,forward]]);
      const takeover=await read();
      assert.equal(takeover.driver,b.seat);
      assert.equal(takeover.gunner,-1);
      assert.ok(takeover.speed>0);
      assert.ok(takeover.driverTick>parked.driverTick && takeover.wheelError<.001);
      await rd.seq([[{},30,brake],[{},2,use],[{},5,{}]]);
      assert.equal((await read()).driver,-1);
      await checkDraws();
    }
    console.log(gpu,'pickup, service truck, buggy after 45 ticks',speeds);
    // P2 moves into the open and stays there through spawn protection.
    await match(3,2);
    for(const h of [0,1]) await rd.cmd(`truck 0 ${h} place`);
    await rd.seq([[{},4,{}],[use,2,{}],[{},3,{}],[change,2,{}],
                  [{},64,{axes:{ly:1}}],[{},92,{}]]);
    const auto=await read(), hp=await rd.read('fighters.hp');
    console.log(gpu,'CPU',auto.pulses,hp.slice(0,2));
    assert.ok(auto.crewTick>0 && auto.handError<.01);
    assert.ok(auto.cpu && auto.pulses>0 && hp[1]<100 && hp[0]===100);
    await rd.seq([[change,2,{}],[{},25,{}]]);
    const off=await read();
    assert.ok(!off.cpu && off.pulses===auto.pulses);
    await checkDraws();
    // The same two players are opponents in TDM and allies in co-op.
    for(const mode of [1,2]){
      await match(1,2,mode);
      const a=await rd.cmd('truck 0 0 place'), b=await rd.cmd('truck 0 1 place');
      await rd.seq([[{},4,{}],[use,2,{}],[{},3,{}],[{},2,use],[{},30,{}]]);
      const seats=await read();
      assert.equal(seats.driver,a.seat);
      assert.equal(seats.gunner,mode===1 ? -1 : b.seat);
      await rd.seq([[{},2,use],[{},5,{}]]);
      const single=await read();
      assert.equal(single.driver,a.seat);
      assert.equal(single.gunner,-1);
      await checkDraws();
    }
    await match(3,1);
    assert.ok(distance(at,await read())<.01);
    console.log(gpu,'driving passed');
  }
} catch(err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
