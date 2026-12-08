// crawler's remains textures (fx.c, the remains): what a fight leaves on the floor for the rest of the floor.
// Each is a splat's strength across it (cartwheel/splats.h: rgb, centred, black at the edge), drawn as a SHADOW splat
// tinted per mark, so white is "takes the most light".
//   fx/remains.png  a body's stain: a soft pool with a ragged edge and a few drops thrown out
//   fx/burnt.png    a blast's burn: a dark core, streaks raying out, a sooty fringe
//   node tools/gen-remains.mjs [out dir (default assets/fx)]
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const out = resolve(process.argv[2] || 'assets/fx');
const N = 256;

function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
const fbm = (x, y, s) => 0.5 * vnoise(x, y, s) + 0.3 * vnoise(x * 2.1, y * 2.1, s + 1) + 0.2 * vnoise(x * 4.3, y * 4.3, s + 2);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// a stain: a pool of radius ~0.55 of the splat with a ragged, noisy edge, darker toward its middle, and drops
function remains(u, v) {
  const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
  const edge = 0.5 + 0.12 * (fbm(Math.cos(a) * 2 + 3, Math.sin(a) * 2 + 3, 5) - 0.5) * 2 + 0.06 * Math.sin(a * 7 + 1);
  let k = 1 - smooth(edge - 0.06, edge + 0.02, r);
  k *= 0.75 + 0.25 * (1 - r / edge);
  k *= 0.85 + 0.15 * fbm(x * 6, y * 6, 9);
  for (let i = 0; i < 9; i++) { // drops flung out
    const da = hash(i, 1, 21) * Math.PI * 2, dr = 0.62 + 0.3 * hash(i, 2, 21), ds = 0.03 + 0.05 * hash(i, 3, 21);
    const d = Math.hypot(x - Math.cos(da) * dr, y - Math.sin(da) * dr);
    k = Math.max(k, 0.8 * (1 - smooth(ds * 0.7, ds, d)));
  }
  return k;
}

// a burn: a dark core, streaks raying out to a ragged edge, a soft sooty fringe
function burnt(u, v) {
  const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
  const rays = 0.55 + 0.35 * Math.pow(vnoise(a * 5 + 10, 0.5, 31), 2.0) + 0.08 * vnoise(a * 17 + 3, 1.5, 33);
  let k = 1 - smooth(rays * 0.55, rays, r);
  k = Math.max(k, 0.55 * (1 - smooth(0.0, 0.92, r))); // the soot
  k *= 0.8 + 0.2 * fbm(x * 5, y * 5, 37);
  return clamp(k * (1 - smooth(0.9, 1.0, r)));
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(out, { recursive: true });
for (const [name, fn] of Object.entries({ remains, burnt })) {
  const px = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = Math.round(clamp(fn((x + 0.5) / N, (y + 0.5) / N)) * 255);
    px[(y * N + x) * 3] = px[(y * N + x) * 3 + 1] = px[(y * N + x) * 3 + 2] = k;
  }
  writeFileSync(resolve(out, `${name}.png`), png(N, N, px));
  console.log('wrote', resolve(out, `${name}.png`));
}
