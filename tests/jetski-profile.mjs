// Review the moving model from the waterline and above, then the player's camera.
import {client,ROOT,BACKENDS} from './lib/jetski-romdev.mjs';
const r = client('gate/jetski-profile');
for (const gpu of BACKENDS) {
  await r.load(ROOT+'/build/cart-wgpu/carts/jetski.wasc',gpu);
  for (const cmd of ['quality high','course 0','craft 1','no_dq 1','race','sw autosteer 1','sw hud 0']) await r.cmd(cmd);
  await r.run(264,[[0,264,'south']]);
  for (const [angle,height,distance] of [[-45,1.8,4.6],[0,1.1,3.1],[45,2.1,4.4],[120,1.7,4.6],[0,0,0]]) {
    for (const cmd of ['cam_side '+distance,'cam_up '+height,'cam_az '+angle]) await r.cmd('sw '+cmd);
    if (!distance) await r.cmd('sw hud 1');
    const frames = distance ? 18 : 180;
    await r.run(frames,[[0,frames,'south']]);
    await r.shot(r.OUT+'/'+gpu+'-'+(distance ? angle : 'chase')+'.png');
    const count = await r.rd('cw.three.missing');
    r.check('all materials drawn',+count===0,String(count));
  }
  await r.tool('host',{op:'shutdown'});
}
await r.bye(r.fails ? 1 : 0);
