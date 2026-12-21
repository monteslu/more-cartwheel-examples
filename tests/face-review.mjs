// Run through the GPU pool with fighter_test and brawler_auto built.
// Save matching views for direct comparisons of the generated character assets.
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {romdev} from './lib/romdev.mjs';
const rd=romdev({session:'character-face-review'});
const out=resolve('out/face-review',process.argv[2]||'current');
mkdirSync(out,{recursive:true});
try {
  for(const gpu of process.argv.slice(3).length ? process.argv.slice(3) : ['gl','webgpu']) {
    const load=async game=>{
      const r=await rd.load(resolve('build/cart-wgpu/carts/'+game+'.wasc'),gpu,
        {deterministicSeed:1, deterministicStepMs:1000/60,isolatedSave:true});
      assert.equal(r.gpu,gpu);
      await rd.step(65);
    };
    const shot=async(name,frames)=>{
      await rd.shot(resolve(out,gpu+'-'+name+'.png'),frames);
      console.log(gpu,name);
    };
    await load('fighter_test');
    await shot('ring',30);
    for(const [a,b] of [[4,3],[0,1],[2,4]]) {
      await rd.cmd('screen select '+a+' '+b+' 0');
      await shot('pair'+a,78);
      assert.equal(await rd.read('game.panel'),0);
      await shot('pose'+a,48);
    }
    await load('brawler');
    await rd.seq([[{south:true},4],[{},28],[{south:true},4],[{},8],[{start:true},4],[{},38]]);
    assert.equal(await rd.read('pick.on'),1);
    await shot('crew',12);
    for(let i=1;i<4;i++) {
      await rd.press('right',4,20);
      await shot('crew'+i,20);
      assert.equal(await rd.read('pick.on'),1);
    }
    await load('brawler_auto');
    for(const command of ['players 4','stage 0','wave 1']) await rd.cmd(command);
    await shot('street',85);
    await rd.cmd('cam 0.46 -3.7 0');
    await shot('close',18);
    await shot('clash',50);
    await rd.cmd('spawn 11 0 0'); // The Matron
    await rd.cmd('cam 0.58 0 0');
    await shot('matron',12);
  }
} catch(e) {console.error(e);await rd.bye(1);}
await rd.bye(0);
