// The craft models against the real ones, read from the model files themselves (no GPU): the shape a player sees.
//   sit-down: the bow short and rounded in plan, not a pointed beak (the generated hull of tools/make-craft.py). Controls:
//     the raked, pointed bow it replaced (tests/jetski-sit-beak.glb) and the first, scooped one (tests/jetski-sit-scoop.glb).
//     Its stern closed and clean: the side whole under the rail, no loose strips (control: the torn 0.56.0 hull, git 0fb19d3),
//     and shaped like the bow, narrowing to a transom with rounded corners (control: the boxy 0.56.1 stern, git dd48ab6).
//   stand-up: the hood stands at least 0.45 m over the tray floor just ahead of the rider's shins and the hull side is at
//     least 0.3 m deep at the stern. Control: the first, blade-like stand-up (tests/jetski-standup-blade.glb).
//   node tests/jetski-craft-models.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), M = join(ROOT, 'games/jetski/assets/models');
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
/** the bow in plan from the model itself: the hull's half beam 0.1 and 0.2 m behind its foremost point (fittings left out) */
function noseOf(file) {
  const b = readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(20 + jl + 8);
  const n = j.nodes.find((x) => x.name === 'Hull'), v = [];
  for (const p of j.meshes[n.mesh].primitives) {
    if (/metal|lamp|nozzle/.test(j.materials[p.material].name)) continue;
    const a = j.accessors[p.attributes.POSITION], bv = j.bufferViews[a.bufferView], f = new Float32Array(bin.buffer, bin.byteOffset + bv.byteOffset + (a.byteOffset || 0), a.count * 3);
    for (let i = 0; i < a.count; i++) v.push([f[i * 3], f[i * 3 + 1], f[i * 3 + 2]]);
  }
  let tip = -Infinity; for (const p of v) tip = Math.max(tip, p[2]);
  const beam = (d) => { let w = 0; for (const p of v) if (Math.abs(p[2] - (tip - d)) < 0.02) w = Math.max(w, Math.abs(p[0])); return w; };
  return { at10: beam(0.1), at20: beam(0.2) };
}
function hullOf(file) {
  const b = readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(20 + jl + 8);
  const nodeOf = (name) => j.nodes.find((n) => n.name === name);
  const verts = (name) => { const n = nodeOf(name), t = n.translation || [0, 0, 0], out = [];
    for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION], v = j.bufferViews[a.bufferView], f = new Float32Array(bin.buffer, bin.byteOffset + v.byteOffset + (a.byteOffset || 0), a.count * 3);
      for (let i = 0; i < a.count; i++) out.push([f[i * 3] + t[0], f[i * 3 + 1] + t[1], f[i * 3 + 2] + t[2], j.materials[p.material].name]); }
    return out; };
  const hull = verts('Hull'), pole = verts('Pole');
  const floor = Math.min(...hull.filter((v) => v[3] === 'mat').map((v) => v[1]));
  const hood = Math.max(...hull.filter((v) => v[2] > 0 && v[2] < 0.6 && Math.abs(v[0]) < 0.15).map((v) => v[1]));
  const stern = hull.filter((v) => v[2] > -0.85 && v[2] < -0.7), wide = Math.max(...stern.map((v) => Math.abs(v[0])));
  const side = stern.filter((v) => Math.abs(v[0]) > wide * 0.88 && v[3] !== 'rubber').map((v) => v[1]);
  const poleXs = pole.filter((v) => v[3] === 'deck').map((v) => v[0]);
  return { hood: hood - floor, side: Math.max(...side) - Math.min(...side), pole: Math.max(...poleXs) - Math.min(...poleXs) };
}
/* the sit-down's bow short and rounded in plan: at least 0.15 m either side of the centre line 0.1 m behind its foremost
 * point and 0.25 m at 0.2 m (the generated hull: about 0.26 and 0.33). Controls: the raked, pointed bow it replaced
 * (tests/jetski-sit-beak.glb, 0.03 m at 0.1 m) and the first, scooped one */
const noseOk = (r) => r.at10 >= 0.15 && r.at20 >= 0.25;
const noseRow = (r) => `half beam ${r.at10.toFixed(2)} m 0.1 m behind the bow's tip, ${r.at20.toFixed(2)} m at 0.2 m`;
const sit = noseOf(join(M, 'craft.glb')), beak = noseOf(join(ROOT, 'tests/jetski-sit-beak.glb')), scoop = noseOf(join(ROOT, 'tests/jetski-sit-scoop.glb'));
check('sit-down: a short rounded bow, no beak', noseOk(sit), noseRow(sit));
check('control: the raked, pointed bow fails it', !noseOk(beak), noseRow(beak));
check('control: the first, scooped bow fails it', !noseOk(scoop), noseRow(scoop));
/* the sit-down's stern solid and clean (tools/make-craft.py lofts it): (1) its side closed: level rays from either side
 * at the hull's height (y -0.12 to 0.3) all along its back two thirds (z -1.35 to -0.1) meet the hull's own side within
 * 15 cm out from the centre line on their own side, not a slot through to the far wall or nothing; (2) nothing torn loose:
 * no piece of the hull under 60 triangles over the keel (the ride plate and nozzle are pieces of their own under the
 * transom), no triangle aft of the transom over the nozzle's top or wider than the ride plate, and none hanging
 * under the keel. Control: the 0.56.0 hull (git 0fb19d3), whose side opened into a slot under the rail and whose rail
 * and rear deck came apart in strips at the back */
const STERN_CONTROL = '0fb19d3';
function sternOf(b) {
  const jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(20 + jl + 8);
  const n = j.nodes.find((x) => x.name === 'Hull'), t = n.translation || [0, 0, 0], tris = [];
  for (const p of j.meshes[n.mesh].primitives) {
    const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC3: 3 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
      return new T(bin.buffer, bin.byteOffset + v.byteOffset + (a.byteOffset || 0), a.count * c); };
    const pos = acc(p.attributes.POSITION), idx = acc(p.indices);
    const V = (i) => [pos[i * 3] + t[0], pos[i * 3 + 1] + t[1], pos[i * 3 + 2] + t[2]];
    for (let i = 0; i < idx.length; i += 3) tris.push([V(idx[i]), V(idx[i + 1]), V(idx[i + 2])]);
  }
  /* pieces, the corners welded by position (1 mm) */
  const key = (v) => v.map((c) => Math.round(c * 1000)).join(','), id = new Map(), par = [];
  const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const vid = (v) => { const k = key(v); if (!id.has(k)) { id.set(k, par.length); par.push(par.length); } return id.get(k); };
  for (const tr of tris) { const [a, b2, c] = tr.map(vid); par[find(a)] = find(b2); par[find(c)] = find(b2); }
  const size = new Map(), ys = new Map(); for (const tr of tris) { const r = find(vid(tr[0])); size.set(r, (size.get(r) || 0) + 1); ys.set(r, (ys.get(r) || 0) + tr[0][1] + tr[1][1] + tr[2][1]); }
  const small = [...size].filter(([r, s]) => s < 60 && ys.get(r) / (3 * s) > -0.05).map(([, s]) => s); /* (the ride plate and the nozzle, under the transom, are pieces of their own) */
  /* the transom: the hull's aft end at the rail's height; aft of it only the ride plate and the nozzle */
  let transom = Infinity; for (const tr of tris) for (const v of tr) if (v[1] > 0.1) transom = Math.min(transom, v[2]);
  let stray = 0, under = 0;
  for (const tr of tris) {
    const c = [0, 1, 2].map((k) => (tr[0][k] + tr[1][k] + tr[2][k]) / 3);
    if (c[2] < transom - 0.005 && (c[1] > 0.0 || Math.abs(c[0]) > 0.3)) stray++;
    if (c[1] < -0.215) under++;
  }
  /* the side: level rays in from x = +-2 */
  const hit = (o, d) => { let best = Infinity;
    for (const [a, b2, c] of tris) { const e1 = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (Math.abs(det) < 1e-12) continue; const s = [o[0] - a[0], o[1] - a[1], o[2] - a[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (w < 0 || u + w > 1) continue;
      const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (tt > 0 && tt < best) best = tt; }
    return best; };
  let rays = 0, open = 0;
  for (let z = -1.35; z <= -0.1 + 1e-9; z += 0.05) {
    for (let y = -0.12; y <= 0.3 + 1e-9; y += 0.06) for (const sg of [1, -1]) {
      rays++; const tt = hit([sg * 2, y, z], [-sg, 0, 0]);
      if (!(sg * (sg * 2 - sg * tt) > 0.15)) open++;
    }
  }
  return { small: small.length, smallTris: small.reduce((a, s) => a + s, 0), stray, under, rays, open };
}
const sternOk = (s) => s.small === 0 && s.stray === 0 && s.under === 0 && s.open === 0;
const sternRow = (s) => `side open to ${s.open} of ${s.rays} rays, ${s.small} loose pieces (${s.smallTris} triangles), ${s.stray} triangles torn off aft of the transom, ${s.under} under the keel`;
const stern = sternOf(readFileSync(join(M, 'craft.glb')));
const sternCtl = sternOf(execFileSync('git', ['-C', ROOT, 'show', `${STERN_CONTROL}:games/jetski/assets/models/craft.glb`], { maxBuffer: 1 << 28 }));
check('sit-down: a closed, clean stern', sternOk(stern), sternRow(stern));
check(`control: the torn stern of ${STERN_CONTROL} fails it`, !sternOk(sternCtl), sternRow(sternCtl));
/* the sit-down's stern shaped like its bow, not a box: in plan its rail (the hull's outside between 0.15 and 0.5 m up)
 * narrows to the transom and rounds off at its corners: 2 cm ahead of the transom at most 0.8 of the half beam 0.6 m
 * aft of the hood, 10 cm ahead at most 0.9 (the rounded stern: 0.65 and 0.81). Control: the 0.56.1 hull (git
 * dd48ab6), a square-cornered box full width to its flat transom (1.00 and 1.00) */
const SHAPE_CONTROL = 'dd48ab6';
function planOf(b) {
  const jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(20 + jl + 8);
  const n = j.nodes.find((x) => x.name === 'Hull'), t = n.translation || [0, 0, 0], tris = [];
  for (const p of j.meshes[n.mesh].primitives) {
    const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC3: 3 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
      return new T(bin.buffer, bin.byteOffset + v.byteOffset + (a.byteOffset || 0), a.count * c); };
    const pos = acc(p.attributes.POSITION), idx = acc(p.indices), V = (i) => [pos[i * 3] + t[0], pos[i * 3 + 1] + t[1], pos[i * 3 + 2] + t[2]];
    for (let i = 0; i < idx.length; i += 3) tris.push([V(idx[i]), V(idx[i + 1]), V(idx[i + 2])]);
  }
  let transom = Infinity; for (const tr of tris) for (const p of tr) if (p[1] > 0.1) transom = Math.min(transom, p[2]);
  /* the section at z: where the triangles' edges cross it */
  const beam = (z) => { let w = 0;
    for (const tr of tris) for (let k = 0; k < 3; k++) { const a = tr[k], c = tr[(k + 1) % 3];
      if ((a[2] - z) * (c[2] - z) > 0 || a[2] === c[2]) continue;
      const f = (z - a[2]) / (c[2] - a[2]), x = a[0] + (c[0] - a[0]) * f, y = a[1] + (c[1] - a[1]) * f;
      if (y > 0.15 && y < 0.5) w = Math.max(w, Math.abs(x)); }
    return w; };
  const mid = beam(-0.6);
  return { at2: beam(transom + 0.02) / mid, at10: beam(transom + 0.1) / mid, mid };
}
const planOk = (r) => r.at2 <= 0.8 && r.at10 <= 0.9;
const planRow = (r) => `half beam at the rail 2 cm ahead of the transom ${r.at2.toFixed(2)}, 10 cm ahead ${r.at10.toFixed(2)} of its ${r.mid.toFixed(2)} m at z -0.6`;
const plan = planOf(readFileSync(join(M, 'craft.glb')));
const planCtl = planOf(execFileSync('git', ['-C', ROOT, 'show', `${SHAPE_CONTROL}:games/jetski/assets/models/craft.glb`], { maxBuffer: 1 << 28 }));
check('sit-down: the stern narrows to a transom with rounded corners', planOk(plan), planRow(plan));
check(`control: the boxy stern of ${SHAPE_CONTROL} fails it`, !planOk(planCtl), planRow(planCtl));
const hullOk = (h) => h.hood >= 0.45 && h.side >= 0.3;
const st = hullOf(join(M, 'standup.glb')), blade = hullOf(join(ROOT, 'tests/jetski-standup-blade.glb'));
check('stand-up: a tall hood and a deep hull', hullOk(st), `hood ${st.hood.toFixed(2)} m over the tray floor, side ${st.side.toFixed(2)} m deep, pole ${(st.pole * 100).toFixed(1)} cm thick`);
check('control: the first, blade-like stand-up fails it', !hullOk(blade), `hood ${blade.hood.toFixed(2)} m, side ${blade.side.toFixed(2)} m`);
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
