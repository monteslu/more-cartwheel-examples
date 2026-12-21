// Verify captured gameplay, including a control that the countdown differs
// from a completed race. Kept separate so the GPU worker only needs romdev.
import {readImage,diffImages} from '../deps/cartwheel-engine/tools/lib/png.mjs';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const dir=resolve('out/jetski-psp',process.argv[2]||'review');
const image=name=>{
  const a=readImage(resolve(dir,name+'.png'));
  assert.deepEqual([a.w,a.h],[480,272]);
  return a;
};
function pixel(a,x,y){const i=4*(480*y+x);return Array.from(a.rgba.slice(i,i+3));}
const different=(a,b)=>assert(diffImages(image(a),image(b)).gt16>.01,a+' and '+b+' should differ');
assert.deepEqual(pixel(image('title'),40,52),[18,24,56]);
if(['tour','full'].includes(process.argv[3])){
  for(let i=1;i<5;i++)different(i===1?'title':'view'+(i-1),'view'+i);
}
if(['jump','full'].includes(process.argv[3])){
  different('approach','line');
  different('arc0','arc9');
  // AIR is drawn at (195,47) in mint. A missed ramp cannot pass the check.
  const arc=image('arc3');
  assert.deepEqual(pixel(arc,199,47),[72,255,215]);
}
if(!['tour','jump'].includes(process.argv[3])){
  different('title','go');different('launch','lean');different('lean','wide');
  if(['race','outside'].includes(process.argv[3])){
    assert.equal(diffImages(image('pause'),image('still')).gt16,0);
    different('pause','resume');
    const end=image('race9');
    const win=pixel(end,141,84)[0]!==255; // gap at the top of V, solid on F
    assert.equal(win,process.argv[3]==='race','finish result');
    assert.deepEqual(pixel(end,470,270),[255,205,62]);
    assert.deepEqual(pixel(end,120,68),[72,255,215]);
    assert.deepEqual(pixel(image('retry'),470,270),[18,24,56]);
    different('race9','retry');
  }
}
console.log('Verified',dir);
