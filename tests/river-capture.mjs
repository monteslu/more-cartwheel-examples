// Stage the two games for an existing remote-gpu-suite runner.
// The worker entry point uses the same gate definitions for every host.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const gates = JSON.parse(readFileSync('tests/river-gates.json'));
const run = (args, cwd='.') => execFileSync(process.execPath,args,{cwd,stdio:'inherit'});
if (process.argv.includes('--worker')) {
  process.env.CW_WORKERS = '0';
  process.env.CW_RIVER_GRID = '1';
  process.env.LD_LIBRARY_PATH = process.cwd()+':'+(process.env.LD_LIBRARY_PATH || '');
  for (const gpu of ['gl','webgpu']) {
    run(['tools/bench-gates.mjs','--gpu',gpu,'--control','--build','build',
      '--out','out/gate/river-gpu/'+gpu,...gates.map(g => g.name)]);
    for (const g of gates) for (const control of [false,true]) {
      const base = 'out/gate/river-carts/'+g.app+'-'+gpu+(control?'-control':'');
      mkdirSync('out/gate/river-carts',{recursive:true});
      run(['tools/run-cart.mjs','--host','chromium','--gpu',gpu,'--app',g.app,
        '--cart',g.app+'.wasc','--frames',String(g.frames),'--start-cmds',
        (control?g.controlStartCmds:g.startCmds).join(';'),'--state',base+'.json',
        '--shot',base+'.png']);
    }
  }
} else {
  const engine = resolve(process.env.CW_ENGINE || '../cartwheel-engine');
  const pool = resolve(process.env.CW_GPU_RUNNER || '../internal-cartwheel/remote-gpu/remote-gpu-suite.mjs');
  const tmp = mkdtempSync(resolve('../river-capture-'));
  try {
    const copy = (src,dest) => cpSync(src,tmp+'/'+dest,{recursive:true,
      filter:path=>!['.git','native-dawn','export'].includes(path.split('/').pop())});
    copy(engine+'/tools','tools');
    copy(engine+'/deps/wasmcart-wgpu','deps/wasmcart-wgpu');
    copy(engine+'/deps/native-dawn/lib/libwebgpu_dawn.so','libwebgpu_dawn.so');
    copy('tests/river-capture.mjs','tests/river-capture.mjs');
    copy('tests/river-gates.json','tests/river-gates.json');
    for (const {app} of gates) {
      const game = app.split('_')[0];
      for (const suffix of ['','.cwpak']) {
        copy('build/native/project/games/'+game+'/'+app+suffix,'build/games/'+app+suffix);
      }
      copy('build/cart-wgpu/carts/'+app+'.wasc',app+'.wasc');
    }
    run([pool,'river-capture','node','tests/river-capture.mjs','--worker'],tmp);
    for (const dir of ['river-gpu','river-carts']) {
      cpSync(tmp+'/out/gate/'+dir,'out/'+dir,{recursive:true});
    }
  } finally {
    rmSync(tmp,{recursive:true,force:true});
  }
  run(['tests/river.mjs','--compare']);
}
