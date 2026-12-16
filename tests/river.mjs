// From the project root. CPU-only unless comparing existing capture files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const engine = resolve(process.env.CW_ENGINE || '../cartwheel-engine');
const read = name => JSON.parse(readFileSync(name, 'utf8'));
const gates = read('tests/river-gates.json');
const out = 'out/river';
const compare = process.argv.includes('--compare');
execFileSync(process.execPath, [engine+'/tools/bench-gates.mjs', '--simulate', '--control',
  '--repeat', '2', '--out', out, ...gates.map(g => g.name)], {
  env: {...process.env, CW_WORKERS:'0', CW_SIM_AUDIO:'1', CW_RIVER_GRID:'1'},
  stdio:['ignore','ignore','inherit']
});
assert.equal(read(out+'/report.json').complete, true);
const datasets = [];
for (const gate of gates) {
  const pair = [];
  for (const control of [false, true]) {
    const suffix = control ? '-control' : '';
    const base = gate.name+'-0'+suffix;
    const s = read(out+'/'+base+'.json');
    const verify = (other, label) => {
      const keys = [...gate.fields,'river.discharge','river.extent'];
      if (!label.startsWith('cart ')) keys.push('river.grid');
      for (const key of keys) {
        assert.deepEqual(other[key], s[key], gate.name+' '+label+' '+key);
      }
    };
    verify(read(out+'/'+gate.name+'-1'+suffix+'.json'), 'repeat');
    const data = Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith('river.'))
      .map(([k,v]) => [k.slice(6),v]));
    assert.equal(data.active,1);
    assert.equal(data.steps,gate.expect['river.steps']);
    assert.ok(data.position.every(Number.isFinite) && data.current.every(Number.isFinite));
    assert.equal(data.grid.length,32*24*5);
    assert.ok(data.grid.every(Number.isFinite));
    assert.ok(data.hash && data.flux_error <= 1e-5*Math.max(1,data.discharge));
    if (control) {
      assert.equal(data.discharge,0);
      assert.deepEqual(data.current,[0,0]);
      assert.equal(data.mud,0);
    } else {
      assert.ok(data.discharge>0 && data.mud>0 && data.exported[0]>0);
      assert.ok(data.grid.some((v,i) => i%5===3 && v<0));
    }
    if (compare) {
      for (const gpu of ['gl','webgpu']) {
        verify(read('out/river-gpu/'+gpu+'/'+base+'.json'), 'native '+gpu);
        verify(read('out/river-carts/'+gate.app+'-'+gpu+suffix+'.json'), 'cart '+gpu);
      }
      data.image = readFileSync('out/river-gpu/gl/'+base+'.png','base64');
    }
    pair.push(data);
  }
  const [on,off] = pair;
  assert.notEqual(on.hash,off.hash);
  const drift = Math.hypot(...on.position.map((v,i) => v-off.position[i]));
  assert.ok(drift>0.1, gate.name+' must respond to the current');
  console.log(gate.name, 'hash',on.hash,'position difference',drift.toFixed(3)+' m');
  datasets.push({name:gate.app.split('_')[0], pair, drift});
}
writeFileSync(out+'/inspector.html',readFileSync('tests/river.html','utf8')
  .replace('/*DATA*/[]', () => JSON.stringify(datasets)));
console.log(compare ? 'CPU, native and cart fields agree.' : 'CPU replays agree.', out+'/inspector.html');
