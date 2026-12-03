// The craft models against the real ones, read from the model files themselves (no GPU): the shape a player sees.
//   sit-down: the bow short and rounded in plan, not a pointed beak (the generated hull of tools/make-craft.py). Controls:
//     the raked, pointed bow it replaced (tests/jetski-sit-beak.glb) and the first, scooped one (tests/jetski-sit-scoop.glb).
//   stand-up: the hood stands at least 0.45 m over the tray floor just ahead of the rider's shins and the hull side is at
//     least 0.3 m deep at the stern. Control: the first, blade-like stand-up (tests/jetski-standup-blade.glb).
//   node tests/jetski-craft-models.mjs
import { readFileSync } from 'node:fs';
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
const hullOk = (h) => h.hood >= 0.45 && h.side >= 0.3;
const st = hullOf(join(M, 'standup.glb')), blade = hullOf(join(ROOT, 'tests/jetski-standup-blade.glb'));
check('stand-up: a tall hood and a deep hull', hullOk(st), `hood ${st.hood.toFixed(2)} m over the tray floor, side ${st.side.toFixed(2)} m deep, pole ${(st.pole * 100).toFixed(1)} cm thick`);
check('control: the first, blade-like stand-up fails it', !hullOk(blade), `hood ${blade.hood.toFixed(2)} m, side ${blade.side.toFixed(2)} m`);
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
