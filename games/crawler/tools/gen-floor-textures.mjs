// crawler's floor textures: one tiling 1024 x 1024 albedo per tileset (assets/textures/<tileset>_floor.png). The floor
// is the stage the fight plays on, so it is painted calm (DESIGN.md, the look): big stones of nearly one value, thin
// crisp joints, soft wide wear, no fine speckle. The interest comes from what lands on it (scorch, remains, decals) and
// from the characters, never from the floor itself. Each sheet is brought to its tileset's mean colour so the bake's
// gains stay right. All generated from integer hashes (periodic, so the sheet tiles seamlessly).
//   node tools/gen-floor-textures.mjs [out dir (default assets/textures)] [tileset ...]
// The sheet's size in metres is the floor's tile in mazebuild.c (TS); keep the two together.
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const N = 1024;
const args = process.argv.slice(2);
const out = resolve(args[0] && !/^[a-z]+$/.test(args[0]) ? args.shift() : 'assets/textures');
const only = args;

// ── periodic noise ──────────────────────────────────────────────────
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mod = (a, p) => ((a % p) + p) % p;
function vnoise(x, y, p, s) { // period p cells
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(mod(a, p), mod(b, p), s);
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
function fbm(u, v, base, oct, s) { // u, v in 0..1 over the sheet
  let t = 0, a = 0.5, f = base, n = 0;
  for (let o = 0; o < oct; o++) { t += a * vnoise(u * f, v * f, f, s + o * 31); n += a; a *= 0.5; f *= 2; }
  return t / n;
}
// periodic Voronoi: distance to the nearest and second nearest seed, the nearest seed's id
function voronoi(u, v, cells, s, jitter = 0.8) {
  const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const cx = ix + i, cy = iy + j;
    const px = cx + 0.5 + (hash(mod(cx, cells), mod(cy, cells), s) - 0.5) * jitter;
    const py = cy + 0.5 + (hash(mod(cx, cells), mod(cy, cells), s + 7) - 0.5) * jitter;
    const d = Math.hypot(x - px, y - py);
    if (d < d1) { d2 = d1; d1 = d; id = mod(cx, cells) * 977 + mod(cy, cells); } else if (d < d2) d2 = d;
  }
  return { d1, d2, edge: d2 - d1, id };
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const scale3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// a stone laid in a grid of `cols` x `rows` per sheet, every other row offset by `off` of a stone: the stone's id, the
// distance to its nearest joint in metres-of-sheet units (0..0.5 of a stone), and which edge is nearest (for the bevel)
function laid(u, v, cols, rows, off) {
  const y = v * rows, row = Math.floor(y), o = row % 2 ? off : 0;
  const x = u * cols + o, col = Math.floor(x);
  const fx = x - col, fy = y - row;
  const ex = Math.min(fx, 1 - fx) / cols, ey = Math.min(fy, 1 - fy) / rows; // in sheets
  return { id: mod(col, cols) * 131 + row, d: Math.min(ex, ey), up: fy < 0.5 && ey <= ex, left: fx < 0.5 && ex < ey };
}

// the joint and bevel shared by every laid floor: a thin dark line, the stone's rounded edge a little darker, its
// top-left lip a hair lighter (light from the north-west, as the scene's key) and soft wear over the face
function stone(base, j, px, var_, s, u, v) {
  const k = 1 + (hash(j.id, 0, s) - 0.5) * var_; // stone to stone: a few per cent
  let c = scale3(base, k);
  const w = fbm(u, v, 3, 3, s + 5); // wide painted wear across the sheet
  c = scale3(c, 0.94 + 0.12 * w);
  const jw = px / N; // joint half width in sheets
  const joint = 1 - smooth(jw * 0.6, jw * 1.6, j.d);
  const bevel = 1 - smooth(jw, jw * 4.5, j.d);
  c = scale3(c, 1 - 0.1 * bevel);
  if ((j.up || j.left) && j.d > jw) c = scale3(c, 1 + 0.07 * (1 - smooth(jw, jw * 3, j.d)));
  return scale3(c, 1 - 0.5 * joint);
}

// a hairline crack across one stone in five: low contrast, painted (a value of 0..1 where it runs)
function hairline(u, v, id, s) {
  if (hash(id, 3, s) > 0.2) return 0;
  const a = hash(id, 4, s) * Math.PI, cx = Math.cos(a), sy = Math.sin(a);
  const w = fbm(u, v, 8, 2, s + id % 97) - 0.5;
  const d = Math.abs((u * cx + v * sy) * 4 - Math.floor((u * cx + v * sy) * 4) - 0.5 + 0.25 * w);
  return 1 - smooth(0.004, 0.012, d);
}

const FLOORS = {
  // the crypt: pale limestone flags, a metre by half a metre, laid in courses; soft grime gathered at the joints
  crypt(u, v) {
    const j = laid(u, v, 4, 4, 0.37);
    let c = stone([0.4, 0.37, 0.31], j, 3.5, 0.08, 11, u, v);
    c = scale3(c, 1 - 0.07 * hairline(u, v, j.id, 13));
    const grime = smooth(0.55, 0.8, fbm(u, v, 4, 2, 17)) * 0.08;
    return scale3(c, 1 - grime);
  },
  // the sewers: big grey-green blocks, a metre square, damp in broad soft patches
  sewer(u, v) {
    const j = laid(u, v, 4, 4, 0.5);
    let c = stone([0.33, 0.37, 0.32], j, 4, 0.07, 23, u, v);
    c = scale3(c, 1 - 0.07 * hairline(u, v, j.id, 27));
    const damp = smooth(0.5, 0.75, fbm(u, v, 2, 2, 29));
    return mix3(c, scale3(c, 0.88), damp * 0.6);
  },
  // the foundry: iron deck plates two metres square with a row of rivets inside each edge, a faint warm tarnish
  foundry(u, v) {
    const j = laid(u, v, 2, 2, 0);
    let c = stone([0.32, 0.295, 0.27], j, 3, 0.05, 37, u, v);
    const pu = mod(u * 2, 1), pv = mod(v * 2, 1), inset = 0.07;
    let r = 9, lit = 0;
    for (const [e, t] of [[pu, pv], [1 - pu, pv], [pv, pu], [1 - pv, pu]]) {
      if (t < inset || t > 1 - inset) continue;
      const d = Math.hypot(e - inset, (mod(t * 6, 1) - 0.5) / 6);
      if (d < r) { r = d; lit = (mod(t * 6, 1) - 0.5) + (e - inset); }
    }
    const rivet = 1 - smooth(0.012, 0.018, r);
    c = mix3(c, scale3(c, lit < 0 ? 1.22 : 0.78), rivet * 0.8);
    const tarnish = smooth(0.55, 0.8, fbm(u, v, 3, 2, 41));
    return mix3(c, [c[0] * 1.08, c[1] * 0.96, c[2] * 0.88], tarnish);
  },
  // the grotto: the cave's own floor, big slabs of slate split by soft cracks, cool violet-grey
  grotto(u, v) {
    const vo = voronoi(u, v, 4, 53, 0.7);
    let c = [0.27, 0.25, 0.285];
    c = scale3(c, 1 + (hash(vo.id, 1, 53) - 0.5) * 0.08);
    c = scale3(c, 0.94 + 0.12 * fbm(u, v, 3, 3, 59));
    const crack = 1 - smooth(0.012, 0.04, vo.edge);
    return scale3(c, 1 - 0.42 * crack);
  },
  // the cathedral: marble tiles a metre square in a quiet checker of two near values, faint veins
  cathedral(u, v) {
    const j = laid(u, v, 4, 4, 0);
    const check = (mod(Math.floor(u * 4), 2) ^ mod(Math.floor(v * 4), 2)) ? 1 : 0;
    const base = check ? [0.33, 0.28, 0.28] : [0.29, 0.26, 0.27];
    let c = stone(base, j, 3, 0.04, 67, u, v);
    const vein = Math.abs(fbm(u + 0.3 * fbm(u, v, 2, 2, 71), v, 3, 3, 73) - 0.5);
    return scale3(c, 1 + 0.06 * (1 - smooth(0.0, 0.03, vein)));
  },
  // the abyss: dark basalt slabs, the cracks between them faintly warm (the deep's heat), kept dim
  abyss(u, v) {
    const vo = voronoi(u, v, 4, 83, 0.7);
    let c = [0.21, 0.15, 0.125];
    c = scale3(c, 1 + (hash(vo.id, 1, 83) - 0.5) * 0.08);
    c = scale3(c, 0.94 + 0.12 * fbm(u, v, 3, 3, 89));
    const crack = 1 - smooth(0.01, 0.035, vo.edge);
    return mix3(c, [0.32, 0.12, 0.05], crack * 0.7);
  },
};

// each tileset's mean colour (the sheets before this pass, 0..255): the bake's floor gains in mazebuild.c are set for it
const MEAN = { crypt: [95, 88, 73], sewer: [81, 92, 79], foundry: [80, 71, 65], grotto: [65, 60, 68], cathedral: [76, 67, 67], abyss: [50, 35, 29] };

// ── PNG (RGB, 8 bit) ────────────────────────────────────────────────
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
for (const [name, fn] of Object.entries(FLOORS)) {
  if (only.length && !only.includes(name)) continue;
  const f = new Float32Array(N * N * 3);
  const sum = [0, 0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = fn((x + 0.5) / N, (y + 0.5) / N);
    for (let k = 0; k < 3; k++) { f[(y * N + x) * 3 + k] = c[k]; sum[k] += c[k]; }
  }
  const gain = [0, 1, 2].map((k) => MEAN[name][k] / 255 / (sum[k] / (N * N)));
  const px = Buffer.alloc(N * N * 3);
  for (let i = 0; i < N * N * 3; i++) px[i] = Math.round(clamp(f[i] * gain[i % 3]) * 255);
  const file = resolve(out, `${name}_floor.png`);
  writeFileSync(file, png(N, N, px));
  console.log('wrote', file);
}
