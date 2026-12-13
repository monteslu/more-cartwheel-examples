// Replay one knee followed by a long hold and an over-the-shoulder throw.
// A looping knee used to lift the rear shoe again with no new input.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {romdev} from './lib/romdev.mjs';

function grapple() {
  const rows=[];
  return f=>{
    const t=rows.length;
    rows.push(f['game.soles']);
    if(t===130) return {stop:true,result:rows};
    return {ports:[{r:t===3 || t===84,west:t===18,axes:{lx:t===84 ? -1 : 0}}],hold:1};
  };
}

const rd=romdev({session:'brawler-grapple-'+process.pid});
try {
  const backends=process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu'];
  for(const gpu of backends) for(const players of [1,3]){
    const cart=resolve(process.env.BRAWLER_CART || 'build/cart-wgpu/carts/brawler_auto.wasc');
    const loaded=await rd.load(cart,gpu,{wgpu:gpu==='webgpu',preferredSize:{width:960,height:540},
      deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(5);
    if(players===1) await rd.cmd('players 1');
    for(const cmd of ['hero 0 1','stage 0','human 1','freeze 1 1.5707963']) await rd.cmd(cmd);
    await rd.step(160);
    assert.equal(await rd.read("game.players"),players);
    const offset=(await rd.read('game.px'))[0]-Number(await rd.read('game.cam'))+.88;
    await rd.cmd('spawn 3 '+offset+' -1.2');
    await rd.cmd('freeze 0');
    if(players===3){
      // Other players pushing the pair used to break the grip by 77 mm.
      await rd.seq([[{},3],[{r:true},2],[{},13],[{west:true},2],[{},34],
        [{r:true,axes:{lx:-1}},2],[{},30]]);
      const [samples,error,clearance]=await rd.read('game.grab');
      console.log(gpu,'crowd',{samples,error,clearance},await rd.read('game.hash'));
      assert.ok(samples>=48 && error<=5 && clearance>150);
      assert.equal(await rd.read('cw.three.undrawn'),0);
      continue;
    }
    const {result:rows}=await rd.policy(grapple,{fields:['game.soles'],every:1,maxFrames:135});
    const [samples,error,clearance]=await rd.read('game.grab');
    console.log(gpu,{samples,error,clearance},await rd.read('game.hash'));
    assert.ok(samples>=100 && error<=5 && clearance>150);
    assert.ok(rows[29][7]>.5 && rows[29][10]>.5);
    for(let t=10;t<126;t++) for(const i of [0,3,6,9]){
      if(i>=6 && t>=19 && t<46) continue;
      // The rear shoe establishes a new support interval when it lands.
      const row=rows[t], ref=rows[i>=6 && t>=46 ? 46 : 15];
      assert.ok(Math.abs(row[i+1])<.006,`sole height at ${t} probe ${i}`);
      assert.ok(Math.hypot(row[i]-ref[i],row[i+2]-ref[i+2])<.006,`drift at ${t} probe ${i}`);
    }
    assert.equal(await rd.read('cw.three.undrawn'),0);
  }
} catch(err) {
  console.error(err);
  await rd.bye(1);
}
await rd.bye(0);
