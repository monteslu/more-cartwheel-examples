// Inspect the assembled riders from the chase, side, front and wide cameras.
// Run in a remote GPU lane. The same input drives both production backends.
import {join} from 'node:path';
import {client,ROOT,BACKENDS} from './lib/jetski-romdev.mjs';
const r=client('jetski-riders');
for(const backend of BACKENDS) {
  await r.load(join(ROOT,'build/cart-wgpu/carts/jetski.wasc'),backend);
  for(const craft of [1,0]) {
    await r.cmd('sw rider 0');
    const shot=async name=>{
      await r.shot(join(r.OUT,backend+'-'+craft+'-'+name+'.png'));
      const missing=await r.rd('cw.three.missing');
      const states=missing ? await r.tool('wasm',{op:'read',name:'cw.three.missing_states'}) : null;
      r.check(backend+' '+craft+' '+name,missing===0,
        states ? Buffer.from(states.hex,'hex').toString().split('\0')[0] : 'all shaders present');
    };
    for(const cmd of ['course 0','craft '+craft,'no_dq 1','race','sw hud 0','sw autosteer 1']) await r.cmd(cmd);
    await r.run(48);
    await shot('grid');
    const [x,y,z]=await r.rd('p0.pos'), yaw=await r.rd('p0.yaw');
    for(const [name,angle] of [['side',2.03],['front',.45]]) {
      await r.cmd('peek '+[x+2.4*Math.sin(yaw+angle),y+1.55,z+2.4*Math.cos(yaw+angle),x,y+1,z].join(' '));
      await r.run(4);
      await shot(name);
    }
    if(craft) for(let i=1;i<6;i++) {
      await r.cmd('sw rider '+i);
      await r.run(4);
      await shot('cast'+i);
    }
    await r.cmd('sw rider 0');
    await r.cmd('peek');
    await r.run(335,[[0,335,'south']]);
    await shot('race');
    for(const n of [6,9,12]) {
      await r.run(n,[[0,n,'south']]);
      await shot('chop'+n);
    }
    if(craft) for(const field of ['ground.foot_gap','ground.hands_gap']) {
      const gap=await r.rd(field);
      r.check(field,gap<.01,gap+' m');
    }
    for(const mode of [1,2,0]) {
      await r.run(54,[[0,6,'south','l'],[6,54,'south']]);
      r.check('camera '+mode,(await r.rd('cam.mode'))[0]===mode,backend);
      await shot('camera'+mode);
    }
  }
}
await r.bye(r.fails?1:0);
