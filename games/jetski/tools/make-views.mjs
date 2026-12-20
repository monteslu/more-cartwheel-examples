// Capture camera changes from the playable cart. The input advances by
// one additional frame per screenshot, including intermediate views.
// Use the final inspection pass to review waterfront materials without HUD.
import { client, ROOT } from '../../../tests/lib/jetski-romdev.mjs';
import { join } from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import { readImage } from '../../../deps/cartwheel-engine/tools/lib/png.mjs';
import { encodeJpeg } from './jpeg-encode.mjs';
import {readCourse} from './course-read.mjs';
const R=client('jetski-ridecam'), D=join(ROOT,'out/gate/new-views');
mkdirSync(D,{recursive:true});
await R.load(join(ROOT,'build/cart-wgpu/carts/jetski.wasc'),'webgpu');
await R.cmd('quality high');
await R.cmd('sw radio_gap 1e10');
for(const [course,craft] of [[0,0],[2,1],[1,0]]){
 for (const text of ['course '+course,'craft '+craft,'no_dq 1','race','sw autosteer 1']) await R.cmd(text);
 await R.run(300,[[0,300,'south']]);
 for(const [mode,frames] of [[1,[170,49,88,56,121]],[2,[114,90,72]],[0,[90]]]){
  for (const [i,n] of frames.entries()){
    await R.run(n,i?[[0,n,'south']]:[[0,7,'south','l'],[7,n,'south']]);
    const got=await R.rd('cam.mode');
    R.check(course+' mode '+mode, +got[0]===mode && +(await R.rd('cw.three.missing'))===0, String(got));
    await R.shot(join(D,course+'-'+mode+'-'+i+'.png'));
  }
 }
}
for (const [index,id] of [[0,'atoll'],[1,'sound'],[3,'harbour']]){
 const course=readCourse(id);
 for(const text of ['course '+index,'race','sw hud 0','wxsw force 0'])await R.cmd(text);
 await R.run(90);
 for(const [mi,name] of course.models.entries()) {
   const p=course.placed.find(p=>p[0]===mi);
   if(!p)continue;
   const [,x,z,yaw]=p;
   const d=index===3?64:17,h=index===3?15:3.4;
   await R.cmd(`peek ${x+d*Math.sin(yaw+.64)} ${h} ${z+d*Math.cos(yaw+.64)} ${x} ${h} ${z}`);
   await R.run(15); await R.shot(join(D,name+'.png'));
   R.check('model '+name, +(await R.rd('cw.three.missing'))===0, String(await R.rd('cw.three.missing')));
 }
}
if (!R.fails) {
  for (const [frame, name] of [['0-1-0','shot-6'],['1-2-0','shot-7'],['hut','jetski-hut']]) {
    const { w, h, rgba } = readImage(join(D, frame + '.png'));
    R.check(name + ' resolution', w === 1920 && h === 1080, w + 'x' + h);
    writeFileSync(join(D, name + '.jpg'), encodeJpeg(w, h, rgba, 94));
  }
}
await R.bye(R.fails ? 1 : 0);
