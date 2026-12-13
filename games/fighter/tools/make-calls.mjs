// Tempo's two calls. A repeating glottal pulse excites three moving formants.
// The unvoiced onsets use breath or high-passed noise. No sampled voice.
import {writeFileSync} from 'node:fs';
const rate = 44100, tau = 2*Math.PI;
function render(name, seed, keys) {
  // Separate noise streams keep edits to one call out of the other.
  function noise() {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  // Each key is [ms, pitch, gain, breath, frication, first three resonances].
  const samples = new Float32Array(Math.round(keys.at(-1)[0]*rate/1000));
  let phase = 0, lo = 0, peak = 0, j = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i*1000/rate;
    while (t > keys[j+1][0]) j++;
    const a = keys[j], b = keys[j+1], u = (t-a[0])/(b[0]-a[0]);
    const mix = k => a[k]+(b[k]-a[k])*u;
    const pitch = mix(1)*(1+.009*Math.sin(.036*t)+.005*noise());
    phase = (phase+pitch/rate)%1;
    let voice = 0;
    for (let h = 1; h*pitch < 6000; h++) {
      const f = h*pitch;
      const band = (k, width) => 1/(1+((f-mix(k))/width)**2);
      const gain = .32/h + band(5,130) + .46*band(6,175) + .19*band(7,220);
      voice += gain*Math.sin(tau*phase*h);
    }
    const n = noise();
    lo += .38*(n-lo);
    samples[i] = Math.tanh(voice*mix(2)+lo*mix(3)+(n-lo)*mix(4));
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const wav = Buffer.alloc(44+samples.length*2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28); wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(wav.length-44,40);
  samples.forEach((v,i)=>wav.writeInt16LE(Math.round(v*25300/peak),44+2*i));
  writeFileSync(new URL('../assets/audio/tempo_'+name+'.wav',import.meta.url),wav);
}
const ee = [335,2480,3260], ah = [830,1380,2720], nasal = [285,1050,2050];
const oh = [535,1040,2530], oo = [335,805,2340], finalN = [270,1660,2500];
render('hee', 214, [
  // A short unvoiced T release into a long, rising "teeee".
  [0,438,0,0,0,...ee],[4,442,0,.07,.54,...ee],[13,456,0,.12,.19,...ee],
  [32,498,.21,.16,.035,...ee],[58,532,.75,.055,0,...ee],
  [119,562,.82,.035,0,...ee],[218,553,.72,.05,0,...ee],
  [287,537,.64,.04,0,...ee],[336,503,.35,.07,0,...ee],
  [364,477,0,0,0,...ee],
  // Leave a gap, then breathe into a higher "heeee" and glide down.
  [447,508,0,0,0,...ee],[471,534,0,.36,.025,...ee],
  [500,561,.12,.27,.01,...ee],[531,594,.72,.065,0,...ee],
  [590,625,.82,.04,0,...ee],[682,607,.74,.04,0,...ee],
  [749,584,.66,.04,0,...ee],[809,526,.49,.055,0,...ee],
  [858,462,.17,.06,0,...ee],[890,427,0,0,0,...ee]
]);
render('sham', 2660695920, [
  [0,185,0,0,0,...ah],[16,193,0,.08,.31,...ah],[78,222,0,.11,.29,...ah],
  [100,247,.64,.06,.04,...ah],[153,258,.8,.03,0,...ah],[204,215,.37,.01,0,...nasal],
  [251,211,.29,.01,0,...nasal],[276,207,0,0,0,...nasal],
  // "Own" starts on a held O, rounds toward U, then closes on N.
  [309,230,0,0,0,...oh],[332,262,.68,.05,0,...oh],
  [388,297,.87,.04,0,...oh],[462,276,.81,.035,0,...oh],
  [540,232,.73,.025,0,415,910,2410],[592,208,.65,.02,0,...oo],
  [628,187,.48,.015,0,...oo],[663,170,.32,.01,0,...finalN],
  [714,154,.23,.01,0,...finalN],[752,146,0,0,0,...finalN]
]);
