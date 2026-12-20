// Integration test for the actual wasmcart-libretro core, including the packaged Dawn sidecar.
// Run under the remote GPU pool. Supply lr_frontend, wasmcart_libretro.so, then optionally a release cart.
// The normal romdev tests exercise the gameplay. This checks the framebuffer presented to the frontend.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const [frontend, core, cart = 'build/cart-wgpu/carts/jetski.wasc'] = process.argv.slice(2).filter(a => a !== '--title-only');
const frames = [555, 580, 610, 611, 612, 613, 614, 615, 650, 690, 730, 770];
const size = process.env.JETSKI_SIZE || '1920x1080';
const dir = resolve('out/gate/jetski-libretro',size);
mkdirSync(dir, {recursive:true});

// Sample the two painted rails outside Cruz's boots, and the dark seat or pump below them.
// Count both sides so a passing rival or a single red buoy can't satisfy the test.
function visible(file, title = false) {
  const data = readFileSync(file);
  const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(data.toString('ascii',0,64));
  assert.ok(header, 'Expected an RGB frame from lr_frontend');
  const w = +header[1], h = +header[2];
  let left = 0, right = 0, dark = 0;
  if (title) {
    // Attract camera looks down on the transom immediately under Cruz's boots.
    for (let y = Math.floor(h*658/1080); y < h*790/1080; y++) {
      for (let x = Math.floor(w*1040/1920); x < w*1250/1920; x++) {
        const i = header[0].length + 3*(y*w+x);
        if (Math.max(data[i],data[i+1],data[i+2]) < 95) dark++;
      }
    }
    return Math.round(dark*1920*1080/(w*h));
  }
  for (let y = Math.floor(h*.68); y < h*.96; y++) {
    for (let x = Math.floor(w*.38); x < w*.62; x++) {
      const i = header[0].length + 3*(y*w+x);
      const r = data[i], g = data[i+1], b = data[i+2];
      if (r > 48 && r > g*1.38 && r > b*1.25 && Math.abs(x-w*.5) > .04*w) {
        if (x < w*.5) left++; else right++;
      }
      if (y > .77*h && Math.max(r,g,b) < 95) dark++;
    }
  }
  return [left,right,dark].map(n => Math.round(n*1920*1080/(w*h)));
}

function launch(key, api, count, options) {
  const result = spawnSync(resolve(frontend),[resolve(core),resolve(cart),'--option','wasmcart_gpu_api='+api,
    '--option','wasmcart_resolution='+size,'--option','wasmcart_quality='+(process.env.PRESET || 'default'),
    '--frames',String(count),...options],{encoding:'utf8',maxBuffer:8<<20});
  const log = result.stdout + result.stderr;
  writeFileSync(resolve(dir,key+'.log'),log);
  assert.equal(result.status,0,result.error?.message || log.slice(-450));
  const backend = /loaded jetski .*WebGPU/.test(log) ? 'WebGPU' : 'GL';
  if (api === 'gl') assert.equal(backend,'GL');
  if (api === 'auto' && process.env.REQUIRE_WEBGPU) assert.equal(backend,'WebGPU',log.slice(0,350));
  console.log(key,backend,size);
}

// Select Free roam and Stand-up on a fresh cart. Cold load the SAME save on both
// APIs. Switching craft on an already running cart bypassed the v0.70.8 bug.
const save = resolve(dir,'free.srm'), menu = resolve(dir,'menu.txt');
const keys = ['down','left','down','down','down','down','right'];
writeFileSync(menu,keys.flatMap((key,i) => [135+14*i+' '+key+' 0 0',139+14*i+' - 0 0']).join('\n')+'\n');
launch('save','gl',330,['--input',menu,'--sram-out',save]);
const state = readFileSync(save);
const offset = state.indexOf(Buffer.from('2KSJ'));
assert.ok(offset >= 0,'No Jetski save');
assert.equal(state.readInt32LE(offset+20),3,'Free roam');
assert.equal(state.readInt32LE(offset+44),1,'Stand-up');
for (const api of ['gl','auto']) {
  const path = f => resolve(dir,api+'-title-'+f+'.ppm');
  const samples = [120,180];
  launch(api+'-title',api,182,['--sram-in',save,...samples.flatMap(f => ['--shot',f+':'+path(f)])]);
  // Startup timing shifts the camera and spray across the stern. Score both
  // samples together, keeping the same required mean coverage per frame.
  let coverage = 0;
  for (const f of samples) {
    const pixels = visible(path(f),true);
    console.log(api,'saved stand-up',f,pixels);
    coverage += pixels;
  }
  if (coverage < 2600 * samples.length) {
    console.error('Missing stand-up transom in',samples.map(path));
    process.exitCode = 1;
  }
}
if (process.argv.includes('--title-only')) process.exit(process.exitCode || 0);

for (const api of ['gl','auto']) for (const rig of ['sit','stand']) {
  const key = api+'-'+rig;
  const input = resolve(dir,key+'.txt');
  const buttons = rig === 'stand' ? [...Array(5).fill('down'),'right',...Array(5).fill('up')] : [];
  const lines = buttons.flatMap((b,i) => [100+12*i+' '+b+' 0 0',104+12*i+' - 0 0']);
  lines.push('232 b 0 0','236 - 0 0','244 b 0 0','248 - 0 0','310 b 0 0');
  writeFileSync(input,lines.join('\n')+'\n');
  const shot = f => resolve(dir,key+'-'+f+'.ppm');
  launch(key,api,772,['--input',input,...[170,...frames].flatMap(f => ['--shot',f+':'+shot(f)])]);
  for (const f of frames) {
    const [l,r,d] = visible(shot(f));
    console.log(key,f,l,r,d);
    if (Math.min(l,r) < 500 || d < 1500) {
      console.error('Inspect missing hull at',shot(f));
      process.exitCode = 1;
    }
  }
}
