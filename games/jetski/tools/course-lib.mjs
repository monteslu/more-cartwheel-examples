// What every course shares: from a course definition (courses/<id>.mjs) to the files the game loads. A definition is a function
// of these helpers that returns:
//   id, name          the file prefix and the name on the menu
//   track             a closed loop of [x, z] control points, metres
//   height(x, z)      the ground, metres over the rest level of the sea
//   paint(p)          [base layer, over layer, blend 0..255] at p = { x, z, y, slope }
//   mask(p)           how free the swell is here, 0..1, p = { x, z, y, r0 }
//   rampMask(r, along, across)  optional local swell multiplier around ramp r, distances in metres
//   maps              name: density 0..1 at p = { x, z, y, slope }, for the scatter
//   placed({ground, pointAt, LEN})  things set by hand on a grid, not scattered: { model, x, z, yaw, scale, solid: [half length, half width], floats }; placed_models names them for the pack
//   keep_clear(x, z)  no buoy or ramp here
//   lying             names of the maps whose things lie on the ground (rocks): kept off any edge steeper than
//   lying_drop        metres of drop within 4 m each way where they start to thin and where they stop (2.5, 4.5), or per map { name: [a, b] }
//   scatter           [model, map, density, scale min, scale max, visible range, seed, sink, tilt] per kind of thing
//   grades            [layer, scan, [r, g, b], uv scale, saturation (1)]: up to eight CC0 terrain scans graded to this place's palette (art/scans, else skyfighter's)
//   cliffs            what tools/cliff-forms.mjs does to the tall slopes; paint then also gets flow, hard, bed, t and wall
//   ramp_count        how many ramps to look for (9): they go in the straightest gaps between buoys with room to land
//   ramp_routes       how many shortcut ramps to look for (0: every one tried failed tests/jetski-ramp-reach.mjs): off the line inside a bend, aimed at the next buoy's right side; and a cluster of three if there is room
//   ramp_big          how many of the ramps are big ones: longer, steeper and higher, for more air (0)
//   ramp_top          how high a ramp's top edge stands over the sea's rest level (5)
//   buoys             { first, step, wobble, offset }, optional
//   landmark          { model, where(x, z) }: stands on the highest ground where says
//   waves             [direction, wavelength, amplitude, amplitude per unit of swell, steepness] x 4
//   swell, tide       [start of the race, end of the race]
//   sky               the sky dome's painted image
//   props             [node, property, value as a scene file writes it]: the light, the weather, the water's colours
//   side_detile       Terrain3D side_detile: how far cliffs hide the rock layer's repeat (0 off, 1 full)
//   sun_disc          how bright the painted sun's disc is (1), for a sky that hides it
//   hook              what makes this place different (src/sim.c's hook_craft), optional; kind 1: an arch over a cut across the
//                     course, shut while the tide stands too high under its lintel, that takes a rider from s_in to s_out; kind 2: a river,
//                     running along (dirx, dirz) at current m/s in midstream and slack half_w metres out from the line
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { clamp, lerp, smooth, hash, fbm, ridged } from './land-math.mjs';
import { shapeCliffs, strongest } from './cliff-forms.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), GAME = resolve(HERE, '..'), OUT = join(GAME, 'assets');
export const QUADS = 896, SPACING = 2, SIZE = QUADS * SPACING, MINH = -48, MAXH = 170;
export { clamp, lerp, smooth, hash, fbm, ridged };

// the track from its control points: a closed Catmull-Rom curve, how far from it, a point along it
export function trackOf(P) {
  const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const track = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], d = P[(i + 2) % P.length];
    for (let k = 0; k < 16; k++) track.push([catmull(a[0], b[0], c[0], d[0], k / 16), catmull(a[1], b[1], c[1], d[1], k / 16)]);
  }
  const cum = [0];
  for (let i = 0; i < track.length; i++) { const a = track[i], b = track[(i + 1) % track.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const LEN = cum[track.length];
  function trackDist(x, z) {
    let best = 1e9;
    for (let i = 0; i < track.length; i += 1) {
      const a = track[i], b = track[(i + 1) % track.length], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < best) best = d;
    }
    return best;
  }
  const pointAt = (s) => {
    s = ((s % LEN) + LEN) % LEN;
    let i = 0; while (cum[i + 1] < s) i++;
    const a = track[i], b = track[(i + 1) % track.length], t = (s - cum[i]) / (cum[i + 1] - cum[i]);
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    return { x: a[0] + dx * t, z: a[1] + dz * t, dx: dx / l, dz: dz / l };
  };
  return { track, LEN, trackDist, pointAt };
}

const helpers = { clamp, lerp, smooth, hash, fbm, ridged, trackOf, SIZE, strongest };
export const load = async (id) => (await import(join(GAME, 'courses', id + '.mjs'))).default(helpers);
const q = (s) => JSON.stringify(s);

/** Everything a course's definition makes: its files under assets/, its data as C, a line of numbers. */
export function makeCourse(def) {
  const dir = join(OUT, 'course', def.id);
  mkdirSync(dir, { recursive: true });
  const { LEN, pointAt } = trackOf(def.track);
  const N = QUADS + 1, H = new Float32Array(N * N), toW = (i) => (i - QUADS / 2) * SPACING;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = def.height(toW(i), toW(j));
  const cliff = def.cliffs ? shapeCliffs(H, N, SPACING, def.cliffs) : null;
  const r16 = new Uint16Array(N * N);
  for (let k = 0; k < N * N; k++) r16[k] = Math.round(clamp((H[k] - MINH) / (MAXH - MINH)) * 65535);
  writeFileSync(join(dir, 'heights.r16'), Buffer.from(r16.buffer));

  // control words (cw_terrain_control)
  const ctl = new Uint32Array(N * N);
  const word = (base, over, blend, ang, scale) => ((base & 31) << 27 | (over & 31) << 22 | (blend & 255) << 14 | (ang & 15) << 10 | (scale & 7) << 7) >>> 0;
  const hAt = (i, j) => H[clamp(j, 0, QUADS) * N + clamp(i, 0, QUADS)];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const y = hAt(i, j), x = toW(i), z = toW(j);
    const nx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * SPACING), nz = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * SPACING), slope = Math.hypot(nx, nz);
    const [base, over, blend] = def.paint({ x, z, y, slope, ...(cliff ? cliff.at(i, j, x, z, y) : null) });
    const h = hash(i >> 2, j >> 2, 61);
    ctl[j * N + i] = word(base, over, Math.round(clamp(blend, 0, 255)), Math.floor(h * 16), 0); // (no uv scale per block: its hard edges drew a grid of rectangles on steep ground)
  }
  writeFileSync(join(dir, 'control.u32'), Buffer.from(ctl.buffer));

  // buoys: pairs of slaloms, alternating sides, spaced so the rhythm reads
  const bd = { first: 70, step: 88, wobble: 14, offset: 8.5, ...(def.buoys || {}) };
  const groundAt = (x, z) => hAt(Math.round(x / SPACING + QUADS / 2), Math.round(z / SPACING + QUADS / 2));
  const placedList = def.placed ? def.placed({ ground: groundAt, pointAt, LEN }) : [];
  const buoys = [];
  let side = 1;
  for (let s = bd.first; s < LEN - 60;) {
    const p = pointAt(s);
    if (def.keep_clear?.(p.x, p.z) || placedList.some((q) => q.solid && Math.hypot(q.x - (p.x - p.dz * side * bd.offset), q.z - (p.z + p.dx * side * bd.offset)) < q.solid[0] + 6)) { s += 30; continue; }
    buoys.push({ x: p.x - p.dz * side * bd.offset, z: p.z + p.dx * side * bd.offset, side, s });
    side = -side;
    s += bd.step + bd.wobble * Math.sin(s * 0.013);
  }
  // the ramps: in the straight gaps between buoys, with open water to land in. Some on the racing line, others off it on the far side
  // from the next buoy, so going for one costs nothing at that buoy: a route to choose
  const tideLow = Math.min(def.tide[0], def.tide[1]), rp = [];
  const clear = (p, side, off, next) => {
    const cx = p.x + p.dz * side * off, cz = p.z - p.dx * side * off, gnd = (x, z) => hAt(Math.round(x / SPACING + QUADS / 2), Math.round(z / SPACING + QUADS / 2));
    for (let a = -22; a <= 90; a += 6) for (const l of [-12, 0, 12]) if (gnd(cx + p.dx * a - p.dz * l, cz + p.dz * a + p.dx * l) > tideLow - 1.2) return null;
    if (def.keep_clear?.(cx, cz) || def.keep_clear?.(cx + p.dx * 40, cz + p.dz * 40)) return null;
    for (const s of placedList.filter((q) => q.solid)) { if (Math.hypot(s.x - cx, s.z - cz) < 66) return null; }
    for (const b of buoys) { const dx = b.x - cx, dz = b.z - cz, al = dx * p.dx + dz * p.dz, la = dx * -p.dz + dz * p.dx; if (Math.abs(al) < 26 && Math.abs(la) < 15) return null; }
    // straight off the lip, a rider must come past the next buoy on its right side, near enough for the game's rule (sim.c's buoys)
    if (next) {
      const q = pointAt(next.s), bx = next.x - cx, bz = next.z - cz, cosA = p.dx * q.dx + p.dz * q.dz;
      if (cosA < 0.6) return null;
      const t = (bx * q.dx + bz * q.dz) / cosA, rx = cx + p.dx * t - next.x, rz = cz + p.dz * t - next.z, lat = (rx * -q.dz + rz * q.dx) * -next.side;
      if (lat < 7 || lat > 42) return null; // (margin: a rider comes off at a small angle. tests/jetski-ramp-reach.mjs)
    }
    return { x: cx, z: cz, dx: p.dx, dz: p.dz, off };
  };
  const cand = [];
  for (let i = 0; i < buoys.length; i++) {
    const A = buoys[i], B = buoys[(i + 1) % buoys.length], s1 = i + 1 < buoys.length ? B.s : B.s + LEN, s = (A.s + s1) / 2;
    const p0 = pointAt(s - 28), p1 = pointAt(s + 50), turn = Math.abs(Math.atan2(p1.dx * p0.dz - p1.dz * p0.dx, p1.dx * p0.dx + p1.dz * p0.dz));
    if (turn > 0.5) continue;
    cand.push({ s, turn, side: B.side, p: pointAt(s), next: B });
  }
  // first a cluster, where the course is most open: two side by side, staggered, to choose between
  const gapRamps = (c, offs) => offs.map(([off, ahead]) => {
    const p = pointAt(c.s + ahead), r = clear(p, c.side, off, c.next);
    return r && { ...r, s: c.s + ahead, kind: 'cluster' };
  });
  let cluster = null;
  for (const c of [...cand].sort((a, b) => a.turn - b.turn)) {
    const g = gapRamps(c, [[-2, 0], [16, 16]]);
    if (g.every(Boolean)) { cluster = g; break; }
  }
  if (cluster) rp.push(...cluster);
  else console.log(`  ${def.id}: no gap open enough for a cluster; gaps tried ${cand.length}`);
  // then shortcuts: a little off the line on the inside of a bend, aimed straight at the next buoy's right side. Near enough to reach from the buoy before and still make the next: tests/jetski-ramp-reach.mjs
  const routes = [];
  for (let s0 = 40; s0 < LEN - 60; s0 += 12) {
    const next = buoys.find((b) => b.s > s0 + 70);
    if (!next) continue;
    const p = pointAt(s0), q = pointAt(next.s);
    const aimLat = 16, ax = next.x + -q.dz * -next.side * aimLat, az = next.z + q.dx * -next.side * aimLat;
    for (const sgn of [-1, 1]) for (const off of [16, 22, 28]) {
      const lx = p.x - p.dz * sgn * off, lz = p.z + p.dx * sgn * off, dx = ax - lx, dz = az - lz, d = Math.hypot(dx, dz);
      if (d < 90 || d > 230) continue;
      const ux = dx / d, uz = dz / d;
      if (ux * p.dx + uz * p.dz < 0.8 || ux * q.dx + uz * q.dz < 0.6) continue; // it must not run across the course
      const saved = next.s - s0 - d - off * 0.3;
      if (saved < 2) continue;
      let ok = true;
      for (let t = -24; t <= d && ok; t += 6) for (const l of [-12, 0, 12]) if (hAt(Math.round((lx + ux * t - uz * l) / SPACING + QUADS / 2), Math.round((lz + uz * t + ux * l) / SPACING + QUADS / 2)) > tideLow - 1.2) { ok = false; break; }
      if (!ok) continue;
      for (const b of buoys) { if (b === next) continue; const bx = b.x - lx, bz = b.z - lz, al = bx * ux + bz * uz, la = bx * -uz + bz * ux; if (al > -30 && al < d && Math.abs(la) < 15) { ok = false; break; } }
      if (ok) routes.push({ x: lx, z: lz, dx: ux, dz: uz, off, s: s0, saved, kind: 'route' });
    }
  }
  routes.sort((a, b) => b.saved - a.saved);
  const want = def.ramp_count ?? 9, far = (x, s) => x.some((r) => { const d = Math.abs(r.s - s); return Math.min(d, LEN - d) < 150; });
  for (const r of routes) { if (rp.filter((q) => q.kind === 'route').length >= (def.ramp_routes ?? 0)) break; if (!far(rp, r.s)) rp.push(r); }
  // and ramps in the straight gaps between, to the count wanted
  cand.sort((a, b) => a.turn - b.turn);
  for (const c of cand) {
    if (rp.length >= want) break;
    if (def.ramp_skip?.some((x) => Math.abs(x - c.s) < 30)) continue; // a gap tests/jetski-ramp-reach.mjs found no way through
    if (rp.some((r) => { const d = Math.abs(r.s - c.s); return Math.min(d, LEN - d) < (LEN / want) * 0.5; })) continue;
    const off = rp.length % 3 === 0 ? 0 : 20;
    const got = clear(c.p, c.side, off, c.next) || clear(c.p, c.side, 0, c.next) || clear(c.p, c.side, 20, c.next);
    if (got) rp.push({ ...got, s: c.s, kind: 'line' });
  }
  for (const r of rp) if (r.kind !== 'line') console.log(`  ${def.id} ${r.kind} s ${r.s.toFixed(0)} off ${r.off}${r.saved ? ' saves ' + r.saved.toFixed(0) + ' m' : ''}`);
  rp.sort((a, b) => a.s - b.s);
  // the big ones: on the line, with the most clear water ahead to fly over and land on, and room for their size
  { const gnd = (x, z) => hAt(Math.round(x / SPACING + QUADS / 2), Math.round(z / SPACING + QUADS / 2));
    const fits = (r) => { for (let a = -36; a <= 150; a += 6) for (const l of [-19, 0, 19]) { const x = r.x + r.dx * a - r.dz * l, z = r.z + r.dz * a + r.dx * l; if (gnd(x, z) > (a < 36 ? tideLow - 1.2 : 0)) return false; } for (const b of buoys) { const dx = b.x - r.x, dz = b.z - r.z, al = dx * r.dx + dz * r.dz, la = dx * -r.dz + dz * r.dx; if (Math.abs(al) < 36 && Math.abs(la) < 20) return false; } return true; };
    const picks = rp.filter((r) => r.kind === 'line' && fits(r));
    let made = 0;
    for (const r of picks) { if (made >= (def.ramp_big ?? 0)) break; if (rp.some((q) => q.big && Math.min(Math.abs(q.s - r.s), LEN - Math.abs(q.s - r.s)) < LEN * 0.25)) continue; r.big = true; made++; }
    if (made < (def.ramp_big ?? 0)) console.log(`  ${def.id}: ${made} of ${def.ramp_big} big ramps found room`); }

  // the wave mask, softened; held down around every ramp, so the approach reads and the launch is the same each time
  const MN = 256, M = new Float32Array(MN * MN), hWorld = (x, z) => hAt(Math.round(x / SPACING + QUADS / 2), Math.round(z / SPACING + QUADS / 2));
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
    const x = ((i + 0.5) / MN - 0.5) * SIZE, z = ((j + 0.5) / MN - 0.5) * SIZE;
    let pad = 1;
    for (const r of rp) {
      const dx = x - r.x, dz = z - r.z, along = dx * r.dx + dz * r.dz;
      const local = def.rampMask?.(r, along, dx * r.dz - dz * r.dx);
      if (local != null) pad = Math.min(pad, local);
      else {
        const al = clamp(along, -60, 30), d = Math.hypot(dx - r.dx * al, dz - r.dz * al);
        pad = Math.min(pad, lerp(0.14, 1, smooth(28, 80, d)));
      }
    }
    M[j * MN + i] = def.mask({ x, z, y: hWorld(x, z), r0: Math.hypot(x, z) }) * pad;
  }
  for (let pass = 0; pass < 6; pass++) {
    const C = M.slice();
    for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
      let s = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += C[clamp(j + b, 0, MN - 1) * MN + clamp(i + a, 0, MN - 1)] * (a ? 1 : 2) * (b ? 1 : 2);
      M[j * MN + i] = s / 16;
    }
  }
  writeFileSync(join(dir, 'wavemask.f32'), Buffer.from(M.buffer));

  // the scatter's density maps
  const DN = 448;
  for (const [name, fn] of Object.entries(def.maps)) {
    const D = new Uint8Array(DN * DN);
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
      const x = ((i + 0.5) / DN - 0.5) * SIZE, z = ((j + 0.5) / DN - 0.5) * SIZE, y = hWorld(x, z);
      const ii = Math.round(x / SPACING + QUADS / 2), jj = Math.round(z / SPACING + QUADS / 2);
      const slope = Math.hypot(hAt(ii + 2, jj) - hAt(ii - 2, jj), hAt(ii, jj + 2) - hAt(ii, jj - 2)) / (4 * SPACING);
      // nothing that lies on the ground grows where the ground drops away within its foot: it would hang in the air
      // (from highest to lowest in the window: a thing lands anywhere in its density texel, the uphill side of a cliff too)
      let drop = 0;
      if (def.lying?.includes(name)) { let lo = 1e9, hi = -1e9; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const v = hAt(ii + a, jj + b); if (v < lo) lo = v; if (v > hi) hi = v; } drop = hi - lo; }
      const ld = def.lying_drop?.[name] ?? def.lying_drop;
      D[j * DN + i] = Math.round(fn({ x, z, y, slope }) * (1 - smooth(ld?.[0] ?? 2.5, ld?.[1] ?? 4.5, drop)) * 255);
    }
    writeFileSync(join(dir, name + '.u8'), Buffer.from(D));
  }

  // the landmark: on the highest ground its place allows
  let lh = [0, -100, 0];
  if (def.landmark) for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) { const x = toW(i), z = toW(j), y = H[j * N + i]; if (def.landmark.where(x, z) && y > lh[1]) lh = [x, y, z]; }
  const start = pointAt(LEN - 28);
  const TK = []; for (let s = 0; s < LEN - 0.01; s += LEN / 256) { const p = pointAt(s); TK.push(p); }

  // this place's palette from the CC0 scans (albedo RGB height A; the normals are used as they are)
  const SRC = resolve(GAME, '../skyfighter/assets/terrain'), SCANS = join(GAME, 'art/scans');
  for (const grade of def.grades) {
    const [name, src, g] = grade;
    const from = existsSync(join(SCANS, src + '-albedo.rgba')) ? SCANS : SRC, a = readFileSync(join(from, src + '-albedo.rgba')), n = readFileSync(join(from, src + '-normal.rgba'));
    const sat = grade[4] ?? 1;
    for (let k = 0; k < a.length; k += 4) { const luma = a[k] * 0.3 + a[k + 1] * 0.59 + a[k + 2] * 0.11; for (let c = 0; c < 3; c++) a[k + c] = Math.min(255, (luma + (a[k + c] - luma) * sat) * g[c]); }
    writeFileSync(join(dir, name + '-albedo.rgba'), a);
    writeFileSync(join(dir, name + '-normal.rgba'), n);
  }

  // the data as C
  const id = def.id;
  const f = (v) => (Number.isInteger(v) ? v + '.0f' : v + 'f');
  let c = `/* generated by tools/make-course.mjs from courses/${id}.mjs */\n`;
  c += `static const float ${id}_track[][4] = {\n` + TK.map((p) => `{${p.x.toFixed(2)}f,${p.z.toFixed(2)}f,${p.dx.toFixed(4)}f,${p.dz.toFixed(4)}f}`).join(',\n') + '\n};\n';
  c += `static const float ${id}_buoys[][4] = { /* x, z, side (+1: pass with the buoy on your right), s */\n` + buoys.map((b) => `{${b.x.toFixed(2)}f,${b.z.toFixed(2)}f,${b.side}.0f,${b.s.toFixed(1)}f}`).join(',\n') + '\n};\n';
  c += `static const float ${id}_ramps[][6] = { /* x, z, yaw, s, how far off the racing line, big */\n` + rp.map((r) => `{${r.x.toFixed(2)}f,${r.z.toFixed(2)}f,${Math.atan2(r.dx, r.dz).toFixed(4)}f,${r.s.toFixed(1)}f,${r.off.toFixed(1)}f,${r.big ? 1 : 0}.0f}`).join(',\n') + '\n};\n';
  const placedModels = [...new Set(placedList.map((q) => q.model))];
  c += `static const char *const ${id}_models[] = { ${placedModels.length ? placedModels.map((m) => q(`res://models/${m}.glb`)).join(', ') : 'NULL'} };\n`;
  c += `static const float ${id}_placed[][8] = { /* model, x, z, yaw, scale, solid half length, half width, floats */\n` + (placedList.length ? placedList.map((p) => `{${placedModels.indexOf(p.model)},${p.x.toFixed(2)}f,${p.z.toFixed(2)}f,${p.yaw.toFixed(4)}f,${p.scale.toFixed(3)}f,${p.solid ? p.solid[0] : 0},${p.solid ? p.solid[1] : 0},${p.floats ? 1 : 0}}`).join(',\n') : '{0,0,0,0,0,0,0,0}') + '\n};\n';
  c += `static const course_scatter ${id}_scatter[] = {\n` + (def.scatter.length ? def.scatter.map(([m, map, d, a, b, r, seed, sink, tilt]) => `{ ${q(`res://models/${m}.glb`)}, ${['pine', 'palm'].includes(m) ? q(`res://models/${m}_far.glb`) : 'NULL'}, ${q(`course/${id}/${map}.u8`)}, ${f(d)}, ${f(a)}, ${f(b)}, ${f(r)}, ${seed}, ${sink}, ${f(tilt)} }`).join(',\n') : '{ NULL }') + '\n};\n';
  c += `static const char *const ${id}_props[][3] = {\n` + (def.props.length ? def.props.map((p) => `{ ${q(p[0])}, ${q(p[1])}, ${q(String(p[2]))} }`).join(',\n') : '{ "", "", "" }') + '\n};\n';
  c += `static const course_def ${id}_course = {\n  .id = ${q(id)}, .name = ${q(def.name)}, .quads = ${QUADS}, .spacing = ${f(SPACING)}, .minh = ${f(MINH)}, .maxh = ${f(MAXH)}, .len = ${LEN.toFixed(2)}f,\n`;
  c += `  .track_n = ${TK.length}, .track = ${id}_track, .buoy_n = ${buoys.length}, .buoys = ${id}_buoys, .ramp_n = ${rp.length}, .ramps = ${id}_ramps, .ramp_top = ${f(def.ramp_top ?? 5)},\n`;
  c += `  .scatter_n = ${def.scatter.length}, .scatter = ${id}_scatter, .model_n = ${placedModels.length}, .models = ${id}_models, .placed_n = ${placedList.length}, .placed = ${id}_placed, .prop_n = ${def.props.length}, .props = ${id}_props,\n`;
  c += `  .layer_n = ${def.grades.length}, .layer = { ${def.grades.map((g) => q(`course/${id}/${g[0]}`)).join(', ')} }, .layer_uv = { ${def.grades.map((g) => f(g[3])).join(', ')} },\n`;
  c += `  .heights = ${q(`course/${id}/heights.r16`)}, .control = ${q(`course/${id}/control.u32`)}, .mask = ${q(`course/${id}/wavemask.f32`)}, .mask_n = ${MN}, .map_n = ${DN}, .sky = ${q(def.sky)},\n`;
  c += `  .landmark = ${def.landmark ? q(`res://models/${def.landmark.model}.glb`) : 'NULL'}, .landmark_at = { ${lh[0].toFixed(2)}f, ${(lh[1] - 0.4).toFixed(2)}f, ${lh[2].toFixed(2)}f },\n`;
  c += `  .start = { ${start.x.toFixed(2)}f, ${start.z.toFixed(2)}f, ${start.dx.toFixed(4)}f, ${start.dz.toFixed(4)}f },\n`;
  c += `  .waves = { ${def.waves.map((w) => `{ ${w.map(f).join(', ')} }`).join(', ')} }, .swell = { ${f(def.swell[0])}, ${f(def.swell[1])} }, .tide = { ${f(def.tide[0])}, ${f(def.tide[1])} },\n`;
  const hk = def.hook;
  c += `  .rain = ${f(def.rain ?? 0)},\n`;
  c += `  .sun_disc = ${f(def.sun_disc ?? 1)},\n`;
  c += `  .side_detile = ${f(def.side_detile ?? 0)},\n`;
  if (hk) c += `  .hook = { .kind = ${hk.kind}, .current = ${f(hk.current ?? 0)}, .x = ${hk.x.toFixed(2)}f, .z = ${hk.z.toFixed(2)}f, .dirx = ${hk.dirx.toFixed(4)}f, .dirz = ${hk.dirz.toFixed(4)}f, .half_w = ${f(hk.half_w)}, .half_len = ${hk.half_len.toFixed(2)}f, .lintel = ${f(hk.lintel)}, .s_in = ${f(hk.s_in)}, .s_out = ${f(hk.s_out)}, .model = ${hk.model ? q(`res://models/${hk.model}.glb`) : 'NULL'} },\n`;
  c += '};\n';
  mkdirSync(join(GAME, 'src/courses'), { recursive: true });
  writeFileSync(join(GAME, 'src/courses', id + '.h'), c);
  const land = H.filter((v) => v > 0).length / H.length * 100;
  console.log(`${id}: track ${LEN.toFixed(0)} m, ${buoys.length} buoys, ${rp.length} ramps, land ${land.toFixed(1)}%`);
  return { H, LEN, buoys, pointAt };
}

/** The list of courses for the game and the pack's file list: src/courses/all.c, and assets/roots.txt's course lines. */
export function writeIndex(defs) {
  let c = '/* generated by tools/make-course.mjs */\n#include "../game.h"\n#include <stddef.h>\n';
  for (const d of defs) c += `#include "${d.id}.h"\n`;
  c += `const course_def *const COURSES[LEVELS] = { ${defs.map((d) => '&' + d.id + '_course').join(', ')} };\n`;
  writeFileSync(join(GAME, 'src/courses/all.c'), c);
  const rootsPath = join(OUT, 'roots.txt');
  const keep = readFileSync(rootsPath, 'utf8').split('\n').filter((l) => l && !l.startsWith('course/') && !/^terrain\//.test(l));
  for (const d of defs) {
    for (const n of ['heights.r16', 'control.u32', 'wavemask.f32', ...Object.keys(d.maps).map((m) => m + '.u8'), ...d.grades.flatMap((g) => [g[0] + '-albedo.rgba', g[0] + '-normal.rgba'])]) keep.push(`course/${d.id}/${n}`);
    { const sky = d.sky.replace('res://', ''); if (!keep.includes(sky)) keep.push(sky); }
    if (d.landmark && !keep.includes(`models/${d.landmark.model}.glb`)) keep.push(`models/${d.landmark.model}.glb`);
    for (const s of d.scatter) { if (!keep.includes(`models/${s[0]}.glb`)) keep.push(`models/${s[0]}.glb`); if (['pine', 'palm'].includes(s[0]) && !keep.includes(`models/${s[0]}_far.glb`)) keep.push(`models/${s[0]}_far.glb`); }
    for (const m of d.placed_models ?? []) if (!keep.includes(`models/${m}.glb`)) keep.push(`models/${m}.glb`);
    if (d.hook?.model && !keep.includes(`models/${d.hook.model}.glb`)) keep.push(`models/${d.hook.model}.glb`);
  }
  writeFileSync(rootsPath, keep.join('\n') + '\n');
}
