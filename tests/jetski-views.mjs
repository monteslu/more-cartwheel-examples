// Exercise the real shoulder edge on both rigs. A held press must cycle only once.
// Use --waterfront to review the architecture from the race-facing side.
import { join } from 'node:path';
import { client, ROOT, BACKENDS } from './lib/jetski-romdev.mjs';
import { readCourse } from '../games/jetski/tools/course-read.mjs';

const R = client('jetski-views'), cart = join(ROOT, 'build/cart-wgpu/carts/jetski.wasc');
async function draws(label) {
  const count = +(await R.rd('cw.three.missing'));
  const states = count ? await R.tool('wasm',{op:'read', name:'cw.three.missing_states'}) : null;
  R.check(label, count === 0, states ? Buffer.from(states.hex, 'hex').toString().split('\0')[0] : '0');
}
for (const gpu of BACKENDS) {
  await R.load(cart, gpu);
  await R.cmd('quality high');
  for (const rig of [0,1]) {
    for (const text of ['course 0', 'craft '+rig, 'no_dq 1', 'race', 'sw autosteer 1']) await R.cmd(text);
    await R.run(320, [[0,320,'south']]);
    for (const mode of [1,2,0]) {
      await R.run(65, [[0,16,'south','l'],[16,65,'south']]);
      const got = await R.rd('cam.mode');
      R.check(gpu+' craft '+rig+' view '+mode, +got[0] === mode && +got[1] === 0, String(got));
      await R.shot(join(R.OUT, gpu+'-'+rig+'-'+mode+'.png'));
      await draws('all draws available');
    }
  }
  if (process.argv.includes('--waterfront')) for (const [index, id] of ['atoll','sound'].entries()) {
    const c = readCourse(id);
    for (const text of ['course '+index, 'race', 'sw hud 0']) await R.cmd(text);
    await R.run(90);
    for (const [mi,name] of c.models.entries()) {
      const [,x,z,yaw] = c.placed.find(p => p[0] === mi);
      const a = yaw+.52;
      await R.cmd(`peek ${x+19*Math.sin(a)} 4.3 ${z+19*Math.cos(a)} ${x} 3.6 ${z}`);
      await R.run(14);
      await R.shot(join(R.OUT, gpu+'-'+name+'.png'));
      await draws(gpu+' '+name+' draws');
    }
  }
  await R.tool('host', {op:'shutdown'});
}
await R.bye(R.fails ? 1 : 0);
