// Procedural images: the mist sprite and the band of evening cloud around the horizon. Every pixel from our own code.
//   node games/jetski/tools/make-effects.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'assets');
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s, perX) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const wx = (q) => (perX ? ((q % perX) + perX) % perX : q);
  return lerp(lerp(hash(wx(xi), yi, s), hash(wx(xi + 1), yi, s), su), lerp(hash(wx(xi), yi + 1, s), hash(wx(xi + 1), yi + 1, s), su), sv);
}
const fbm = (x, y, oct, s, perX) => { let a = 0.5, f = 1, sum = 0, n = 0; for (let i = 0; i < oct; i++) { sum += a * vnoise(x * f, y * f, s + i, perX ? perX * f : 0); n += a; a *= 0.5; f *= 2; } return sum / n; };
function png(w, h, bytes) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(bytes.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function save(rel, w, h, bytes) { const p = join(OUT, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, png(w, h, bytes)); }

// mist: a soft torn puff, not a disc
{
  const N = 256, b = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, r = Math.hypot(x, y);
    const n = fbm(i / N * 7, j / N * 7, 5, 3), n2 = fbm(i / N * 18 + 5, j / N * 18, 3, 9);
    const edge = 1 - smooth(0.25 + 0.5 * n, 0.65 + 0.42 * n, r);
    const a = clamp(edge * (0.45 + 0.75 * smooth(0.25, 0.75, n * 0.75 + n2 * 0.25)));
    const k = i * 4 + j * N * 4;
    b[k] = b[k + 1] = b[k + 2] = 255; b[k + 3] = Math.round(a * 255);
  }
  save('effects/mist.png', N, N, b);
}

// the sun's sprite: a small hot core in a wide glow
{
  const N = 256, b = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const r = Math.hypot((i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1);
    const v = 1 - smooth(0.0, 1.0, r);
    const a = clamp(0.0018 * Math.pow(v, 5) + 0.9 * (1 - smooth(0.05, 0.075, r)));
    const k = (i + j * N) * 4;
    b[k] = b[k + 1] = b[k + 2] = Math.round(a * 255); b[k + 3] = 255;
  }
  save('effects/sun.png', N, N, b);
}

// a sky, painted: u = azimuth (the sun's way at u = 0.5), v from the top of the sky (0) to the horizon (1) with
// el = (1 - v)^1.7 of 90 degrees, so most of the texels lie low down where the eye looks
function paintSky(path, S) {
  const W = 4096, H = 1024, b = new Uint8Array(W * H * 4);
  const PER = 32;
  const billow = (x, y, oct, s) => { let a = 0.5, f = 1, sum = 0, n = 0; for (let i = 0; i < oct; i++) { sum += a * (1 - Math.abs(2 * vnoise(x * f, y * f, s + i, PER * f) - 1)); n += a; a *= 0.52; f *= 2; } return sum / n; };
  const dens = (u, el) => {
    const X = u * PER, e = el * 5.5; // el here 0 horizon .. 1 at about 16 degrees
    const wx = (fbm(X * 0.5, e * 1.2, 3, 21, PER * 0.5) - 0.5) * 1.6, wy = (fbm(X * 0.5 + 9, e * 1.2 + 5, 3, 22, PER * 0.5) - 0.5) * 0.5;
    const towers = fbm(X * 0.12, 3.3, 3, 33, Math.round(PER * 0.12));
    const top = 0.16 + 0.5 * smooth(0.44, 0.68, towers) + 0.14 * fbm(X * 0.6, 9.1, 2, 34, Math.round(PER * 0.6));
    const puff = billow(X + wx, e * 3 + wy, 6, 31);
    return smooth(0.5, 0.63, puff + 0.42 * (1 - smooth(top * 0.2, top, el)) - 0.36);
  };
  const mix3 = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const { ZEN, MID, HIGHW, LOWW, AWAY, AWAYLOW, HAZE0, HAZE1, CIR0, CIR1, SHADE0, SHADE1, LIGHT0, LIGHT1, RIM, cover } = S;
  for (let j = 0; j < H; j++) {
    const el = Math.pow(1 - (j + 0.5) / H, 1.7); // 0 horizon, 1 zenith
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W;
      const az = Math.abs(u - 0.5) * 2, near = Math.pow(1 - az, 1.6);
      // the sky's own light, warmest low down on the sun's side
      const band = mix3(mix3(AWAYLOW, LOWW, near), mix3(AWAY, HIGHW, near), smooth(0.0, 0.1, el));
      let c = mix3(band, MID, smooth(0.05, 0.3 - 0.06 * near, el));
      c = mix3(c, ZEN, smooth(0.28, 0.85, el));
      const haze = (1 - smooth(0.0, 0.035, el));
      c = mix3(c, mix3(HAZE0, HAZE1, near), haze * 0.75);
      // high streaks, lit from below, thinning away from the sun
      const wob = fbm(u * 10, el * 3, 2, 42, 10);
      const cirrus = smooth(0.55, 0.82, fbm(u * PER * 1.5 + 3 * wob, el * 34, 5, 41, PER * 1.5)) * smooth(0.1, 0.22, el) * (1 - smooth(0.55, 0.85, el)) * 0.5;
      c = mix3(c, mix3(CIR0, CIR1, near), cirrus);
      // a storm's ceiling, in place of a bank: a layer of scud over a flat sea, seen in perspective, soft all the way (a bank's hard towers, lit by four
      // samples, read as contour lines stretched this far up the sky). The sun is at u = 0.5, along -x of the layer
      if (S.scud) {
        const ang = el * 1.5708, t = 1 / (Math.tan(ang) + 0.16), az = u * 6.28318;
        const px = Math.cos(az) * t * 2.2 + 300, pz = Math.sin(az) * t * 2.2 + 300;
        const warpA = fbm(px * 0.7, pz * 0.7, 3, 51, 4096) - 0.5, warpB = fbm(px * 0.7 + 40, pz * 0.7, 3, 54, 4096) - 0.5;
        const X = px * 1.1 + warpA * 0.8, Z = pz * 2.2 + warpB * 0.8; // torn along the wind
        const mass = fbm(X, Z, 5, 52, 4096), tear = fbm(X * 4, Z * 4, 4, 53, 4096);
        const dens = smooth(0.36, 0.62, mass * 0.8 + tear * 0.2);
        const lit = smooth(-0.06, 0.08, fbm(X - 0.09, Z, 5, 52, 4096) - mass);
        const k = mix3(mix3(SHADE0, SHADE1, near), mix3(LIGHT0, LIGHT1, near), lit * 0.75 + 0.25 * tear);
        c = mix3(c, k, dens * smooth(0.006, 0.05, el));
      }
      // a bank of cumulus on the horizon, its near side in shade, lit along the edge toward the sun
      if (!S.scud && el < (cover > 1 ? 1.01 : 0.42)) {
        const e0 = el / (0.18 * cover);
        const d = dens(u, e0) * smooth(0, 0.006, el);
        if (d > 0.002) {
          const sd = u > 0.5 ? -1 : 1;
          let od = 0;
          for (let q = 1; q <= 4; q++) od += dens(u + sd * q * 0.0024, e0 + q * 0.016);
          const lit = Math.exp(-od * 0.7);
          const shade = mix3(SHADE0, SHADE1, near), light = mix3(LIGHT0, LIGHT1, near);
          let k = mix3(shade, light, lit);
          const rim = (1 - smooth(0.12, 0.65, d)) * Math.pow(near, 1.5); k = mix3(k, RIM, rim);
          c = mix3(c, k, d * (1 - 0.5 * Math.pow(near, 8) * (1 - smooth(0, 0.08, el))));
        }
      }
      const q = (i + j * W) * 4;
      b[q] = Math.round(clamp(Math.pow(c[0], 1 / 2.2)) * 255); b[q + 1] = Math.round(clamp(Math.pow(c[1], 1 / 2.2)) * 255); b[q + 2] = Math.round(clamp(Math.pow(c[2], 1 / 2.2)) * 255); b[q + 3] = 255;
    }
  }
  save(path, W, H, b);
}
// Crater Atoll's evening
paintSky('textures/sky.png', {
  ZEN: [0.03, 0.085, 0.24], MID: [0.1, 0.22, 0.48], HIGHW: [0.95, 0.42, 0.2], LOWW: [1.0, 0.6, 0.22], AWAY: [0.34, 0.26, 0.44], AWAYLOW: [0.62, 0.38, 0.44],
  HAZE0: [0.9, 0.72, 0.68], HAZE1: [1.0, 0.8, 0.5], CIR0: [1.0, 0.82, 0.8], CIR1: [1.0, 0.66, 0.42],
  SHADE0: [0.3, 0.27, 0.38], SHADE1: [0.42, 0.26, 0.28], LIGHT0: [1.0, 0.78, 0.72], LIGHT1: [1.0, 0.68, 0.34], RIM: [1.0, 0.86, 0.56], cover: 1,
});
// Gale Bank's squall: cloud to the top, black overhead, a torn pale line at the horizon
paintSky('textures/sky-storm.png', {
  ZEN: [0.035, 0.045, 0.06], MID: [0.08, 0.1, 0.12], HIGHW: [0.26, 0.3, 0.32], LOWW: [0.58, 0.62, 0.58], AWAY: [0.09, 0.11, 0.13], AWAYLOW: [0.2, 0.24, 0.26],
  HAZE0: [0.3, 0.34, 0.36], HAZE1: [0.6, 0.62, 0.56], CIR0: [0.1, 0.12, 0.14], CIR1: [0.2, 0.22, 0.22],
  SHADE0: [0.03, 0.04, 0.05], SHADE1: [0.06, 0.07, 0.08], LIGHT0: [0.14, 0.17, 0.2], LIGHT1: [0.34, 0.36, 0.36], RIM: [0.5, 0.52, 0.48], cover: 6, scud: true,
});
// Iron Quay's night: black over the sea, the city's sodium glow on the low cloud
paintSky('textures/sky-harbour.png', {
  ZEN: [0.004, 0.006, 0.014], MID: [0.012, 0.016, 0.03], HIGHW: [0.16, 0.08, 0.05], LOWW: [0.32, 0.17, 0.08], AWAY: [0.11, 0.06, 0.05], AWAYLOW: [0.26, 0.14, 0.08],
  HAZE0: [0.3, 0.17, 0.09], HAZE1: [0.42, 0.24, 0.12], CIR0: [0.05, 0.04, 0.05], CIR1: [0.09, 0.06, 0.05],
  SHADE0: [0.03, 0.03, 0.04], SHADE1: [0.05, 0.04, 0.04], LIGHT0: [0.16, 0.1, 0.07], LIGHT1: [0.22, 0.13, 0.08], RIM: [0.2, 0.12, 0.08], cover: 3,
});
// Red Reach's noon: a hard blue with thin high cloud
paintSky('textures/sky-canyon.png', {
  ZEN: [0.05, 0.16, 0.46], MID: [0.2, 0.42, 0.72], HIGHW: [0.72, 0.8, 0.86], LOWW: [0.84, 0.8, 0.72], AWAY: [0.4, 0.56, 0.76], AWAYLOW: [0.72, 0.66, 0.6],
  HAZE0: [0.82, 0.72, 0.62], HAZE1: [0.92, 0.84, 0.74], CIR0: [0.9, 0.92, 0.95], CIR1: [1, 1, 0.98],
  SHADE0: [0.62, 0.66, 0.72], SHADE1: [0.72, 0.74, 0.76], LIGHT0: [0.96, 0.96, 0.96], LIGHT1: [1, 1, 0.98], RIM: [1, 1, 1], cover: 0.5,
});
// Cold Sound's overcast morning: cloud to the top of the sky, a pale break low on the sun's side
paintSky('textures/sky-sound.png', {
  ZEN: [0.26, 0.31, 0.38], MID: [0.34, 0.4, 0.47], HIGHW: [0.62, 0.64, 0.64], LOWW: [0.82, 0.8, 0.72], AWAY: [0.36, 0.41, 0.47], AWAYLOW: [0.46, 0.51, 0.56],
  HAZE0: [0.56, 0.6, 0.64], HAZE1: [0.8, 0.78, 0.72], CIR0: [0.62, 0.66, 0.7], CIR1: [0.82, 0.8, 0.74],
  SHADE0: [0.2, 0.23, 0.28], SHADE1: [0.28, 0.3, 0.33], LIGHT0: [0.58, 0.61, 0.65], LIGHT1: [0.86, 0.84, 0.78], RIM: [0.95, 0.92, 0.84], cover: 5, scud: true,
});
// a ramp's deck: 18 m wide (u), 40 m long (v, 0 at the low end): worn steel plates, seams and rivets, rust from the seams, tyre-black scuffs
// up the middle, chevrons and hazard paint at the lip worn through where hulls run.
// The paint is soft (bold false): two chevrons 11 m apart in a dull ochre and the lip's stripes in a dirty cream and rust
// orange, a shade over the steel. Bright amber chevrons every 7 m and a cream lip (bold true, ramp-deck-bold.png: the
// look before, kept for the flash sweep's control, sw deck_soft 0) went by under a chase camera up the deck four or
// five times a second, each a flash over the bottom of the picture
for (const bold of [false, true]) {
  const W = 1024, H = 2048, b = new Uint8Array(W * H * 4);
  const SP = bold ? 7 : 11, CHEV = bold ? [0.95, 0.7, 0.08] : [0.5, 0.38, 0.1], CREAM = bold ? [0.78, 0.74, 0.62] : [0.4, 0.37, 0.31], RUST = bold ? [0.86, 0.36, 0.05] : [0.5, 0.3, 0.1];
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const PW = 4.5, PL = 5, RIV = 0.35;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const X = (i + 0.5) / W * 18, Z = (j + 0.5) / H * 40, u = X / 18, c = (X - 9) / 9;
    const px = X / PW, pz = Z / PL, cx = Math.floor(px), cz = Math.floor(pz), fx = (px - cx) * PW, fz = (pz - cz) * PL;
    const edge = Math.min(fx, PW - fx, fz, PL - fz);
    const big = fbm(X * 0.5, Z * 0.5, 4, 301), fine = fbm(X * 3, Z * 3, 4, 302), grit = fbm(X * 14, Z * 14, 2, 303);
    const shade = 0.82 + 0.3 * hash(cx, cz, 304);
    let col = mix([0.2, 0.21, 0.2], [0.33, 0.32, 0.29], big).map((v) => v * shade * (0.86 + 0.28 * grit));
    // chevrons up the middle, faded
    const zc = ((Z + Math.abs(c) * 7) % SP), chev = Z > 8 && Z < 31 ? smooth(1.0, 1.15, zc) * (1 - smooth(2.1, 2.25, zc)) * (1 - smooth(0.36, 0.4, Math.abs(c))) : 0;
    // the warning stripes at the lip, diagonal
    const lip = smooth(33.9, 34, Z), stripe = ((X + Z) % 3) < 1.5;
    // where hulls run the paint is worn through
    const wear = smooth(0.3, 0.72, (1 - smooth(0.05, 0.55, Math.abs(c))) * 0.75 + 0.5 * fine + 0.25 * grit - 0.1);
    const keep = 1 - wear * 0.85;
    // (amber, worn less than the rest: the way up reads from far down the course)
    col = mix(col, CHEV, chev * (0.55 + 0.45 * keep) * 0.92);
    col = mix(col, stripe ? RUST : CREAM, lip * (0.5 + 0.5 * keep));
    // scuffs: dark streaks along the run, thick up the middle
    const streak = fbm(X * 7, Z * 0.25, 3, 305), sc = smooth(0.56, 0.72, streak) * (1 - smooth(0.25, 0.8, Math.abs(c)));
    col = mix(col, [0.045, 0.045, 0.05], sc * 0.65);
    // rust: runs from the seams down the slope, and in blooms
    const bloom = smooth(0.58, 0.74, big * 0.55 + fine * 0.45), run = (1 - smooth(0.02, 0.1 + 1.6 * fine, fz)) * smooth(0.35, 0.6, fbm(X * 4, cz * 3.1, 2, 306));
    const rust = Math.max(bloom * 0.8, run * 0.85);
    col = mix(col, mix([0.3, 0.12, 0.05], [0.5, 0.24, 0.09], fine), rust * (1 - lip * 0.5));
    // seams and weld beads, rivets along them
    const seam = 1 - smooth(0.02, 0.05, edge);
    col = mix(col, [0.025, 0.025, 0.03], seam * 0.95);
    const bead = smooth(0.05, 0.07, edge) * (1 - smooth(0.09, 0.12, edge));
    col = col.map((v) => v * (1 + 0.35 * bead));
    const onX = Math.min(fx, PW - fx) < 0.16 || Math.min(fz, PL - fz) < 0.16;
    if (onX) {
      const rx = Math.min(fx, PW - fx) < 0.16 ? 0.12 : ((fx + RIV / 2) % RIV) - RIV / 2 + 0, dummy = 0;
      const ax = Math.min(fx, PW - fx) < 0.16 ? Math.min(fx, PW - fx) - 0.1 : ((fx + RIV / 2) % RIV) - RIV / 2;
      const az = Math.min(fz, PL - fz) < 0.16 ? Math.min(fz, PL - fz) - 0.1 : ((fz + RIV / 2) % RIV) - RIV / 2;
      const d = Math.hypot(ax, az), rv = 1 - smooth(0.035, 0.05, d);
      col = col.map((v) => v * (1 + 0.8 * rv * (az < 0 ? 1 : 0.3)) + 0 * rx * dummy);
    }
    const q = (i + j * W) * 4;
    for (let k = 0; k < 3; k++) b[q + k] = Math.round(clamp(Math.pow(clamp(col[k]), 1 / 2.2)) * 255);
    b[q + 3] = 255;
  }
  save(bold ? 'textures/ramp-deck-bold.png' : 'textures/ramp-deck.png', W, H, b);
}

// a ramp's timber deck (the courses whose ramps are slipways and jetties: src/view.c RAMP_SKIN): planks across the run,
// weathered grey-brown, the same chevrons up the middle and the striped lip (soft paint, or bold as before), nail heads
// in rows on the joists
for (const bold of [false, true]) {
  const W = 1024, H = 2048, b = new Uint8Array(W * H * 4);
  const SP = bold ? 7 : 11, CHEV = bold ? [0.95, 0.7, 0.08] : [0.5, 0.38, 0.1], CREAM = bold ? [0.85, 0.82, 0.74] : [0.42, 0.38, 0.31], RUST = bold ? [0.86, 0.36, 0.05] : [0.5, 0.3, 0.1];
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const PL = 0.32, JOIST = 2.25;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const X = (i + 0.5) / W * 18, Z = (j + 0.5) / H * 40, c = (X - 9) / 9;
    const pk = Math.floor(Z / PL), fz = Z / PL - pk, shift = hash(pk, 3, 501) * 6, seg = Math.floor((X + shift) / 6), fx = ((X + shift) / 6) - seg;
    const tone = 0.6 + 0.3 * hash(pk, seg, 502), grain = fbm(X * 0.6 + pk * 7.1, Z * 9, 4, 503), knot = smooth(0.8, 0.86, fbm(X * 1.7, Z * 1.7 + pk, 3, 504));
    let col = mix([0.34, 0.24, 0.15], [0.52, 0.38, 0.25], grain).map((v) => v * tone * (1 - 0.35 * knot));
    // grey where the sun and the salt have had it, along the edges of the run
    col = mix(col, [0.48, 0.46, 0.42], 0.3 * smooth(0.35, 0.95, Math.abs(c)) * fbm(X * 0.3, Z * 0.3, 3, 505));
    // gaps between planks and at their butt joints
    const gap = 1 - smooth(0.0, 0.05, Math.min(fz, 1 - fz)) * smooth(0.0, 0.008, Math.min(fx, 1 - fx));
    col = mix(col, [0.03, 0.025, 0.02], gap * 0.9);
    // nails on the joists
    const jx = ((X + JOIST / 2) % JOIST) - JOIST / 2, nail = 1 - smooth(0.025, 0.04, Math.hypot(jx, (fz - 0.5) * PL * 0.6));
    col = col.map((v) => v * (1 - 0.6 * nail));
    // the chevrons and the lip, painted on
    const zc = ((Z + Math.abs(c) * 7) % SP), chev = Z > 8 && Z < 31 ? smooth(1.0, 1.15, zc) * (1 - smooth(2.1, 2.25, zc)) * (1 - smooth(0.36, 0.4, Math.abs(c))) : 0;
    const lip = smooth(33.9, 34, Z), stripe = ((X + Z) % 3) < 1.5, worn = 0.75 + 0.25 * fbm(X * 3, Z * 3, 3, 506);
    col = mix(col, CHEV, chev * worn * (1 - gap));
    col = mix(col, stripe ? RUST : CREAM, lip * worn * (1 - gap));
    const q = (i + j * W) * 4;
    for (let k = 0; k < 3; k++) b[q + k] = Math.round(clamp(Math.pow(clamp(col[k]), 1 / 2.2)) * 255);
    b[q + 3] = 255;
  }
  save(bold ? 'textures/ramp-deck-wood-bold.png' : 'textures/ramp-deck-wood.png', W, H, b);
}
