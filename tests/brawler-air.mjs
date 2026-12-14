// Use with-gpu-suite.mjs. Replay both sides of the late kick cutoff and
// the last accepted attack tick. The final jump hits a real opponent.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { romdev } from './lib/romdev.mjs';
const rd = romdev({session:'brawler-air-'+process.pid});
const cart = resolve(process.env.BRAWLER_AIR_CART || 'build/cart-wgpu/carts/brawler_auto.wasc');

function jump(delay) {
  const rows = [];
  return f => {
    const n = rows.length;
    rows.push({x:f['game.px'][0], state:f['game.state'][0], sole:[...f['game.soles']], hits:f['game.hits']});
    if (n === 82) return {stop:true,result:rows};
    return {ports:[{south:n===0,west:n===delay}],hold:1};
  };
}

function check(rows, delay, hero) {
  const impact = delay===41;
  const land = rows.findIndex((r,i)=>i>1 && r.state===0);
  assert.equal(land,impact ? 58 : 48,'air time or hit stop changed');
  assert.ok(rows.slice(1,land).every(r=>r.state===3));
  assert.equal(rows.at(-1).hits-rows[0].hits,Number(impact));
  const reach = i => Math.max(...rows.map(r=>r.sole[i]-r.x));
  if (delay<=35) assert.ok(reach(6)>.9,'rear heel never extended');
  else if (delay<=42) assert.ok(reach(0)>.7,'missing lead foot kick');
  else assert.ok(reach(0)<.4 && reach(6)<0,'attack after the cutoff');
  if (impact) {
    // The shoe meets the target, holds while play stops, then returns.
    const contact = rows[46];
    assert.ok(contact.sole[0]-contact.x>.7);
    for (const r of rows.slice(47,54))
      assert.ok(r.sole.every((v,i)=>Math.abs(v-contact.sole[i])<.001),'leg recoiled during hit stop');
  }
  if (delay===12) {
    // Compare the heel relative to the body at the same point on each
    // side of the jump, removing the discrete vertical travel.
    const heel = t => rows[t].sole[7]-(t-1)*(6.8/60-.0025*(t-2));
    const change = heel(40)-heel(19);
    if (hero===1) assert.ok(change<-.16,'Mika lost the downward sweep');
    if (hero===2) assert.ok(change>.02,'Jet lost the rising heel');
  }
  let peak = 0;
  for (let t=1;t<=land;t++) {
    const a = rows[t-1].sole, b = rows[t].sole;
    for (const k of [0,3,6,9])
      peak = Math.max(peak, Math.hypot(b[k]-a[k],b[k+1]-a[k+1],b[k+2]-a[k+2]));
  }
  assert.ok(peak<.70,'shoe jumped '+peak+' m in one frame');
  for (const r of rows.slice(land))
    for (const k of [1,4,7,10]) assert.ok(Math.abs(r.sole[k])<.004,'unplanted landing');
  return peak;
}

try {
  for (const gpu of process.argv.length>2 ? process.argv.slice(2) : ['gl','webgpu']) {
    const loaded = await rd.load(cart,gpu,{deterministicSeed:1,deterministicStepMs:1000/60});
    assert.equal(loaded.gpu,gpu);
    await rd.step(5);
    for (const hero of [0,1,2,17]) {
      await rd.cmd('hero 0 '+hero);
      await rd.cmd('stage 0');
      await rd.cmd('human 1');
      await rd.cmd('freeze 1 1.5707963');
      await rd.step(160);
      for (const delay of [42,5,12,35,36,43,41]) {
        if (delay===41) {
          const x = (await rd.read('game.px'))[0]-Number(await rd.read('game.cam'))+1.18;
          await rd.cmd('spawn 3 '+x+' -1.2');
        }
        const fields = ['game.px','game.state','game.soles','game.hits'];
        const {result} = await rd.policy(jump,{fields,every:1,maxFrames:85},delay);
        const peak = check(result,delay,hero);
        console.log(gpu,hero,delay,'peak cm',(100*peak).toFixed(1));
      }
      for (const key of ['cw.three.missing','cw.three.undrawn']) assert.equal(+await rd.read(key),0);
    }
  }
} catch (e) {
  console.error(e);
  await rd.bye(1);
}
await rd.bye(0);
