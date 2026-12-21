// Generates every fighter and enemy as a skinned glb (one bone layout, per-character proportions, the same clip
// library) into assets/models/. Run:
//   node tools/make-characters.mjs [name ...]
// Facing is +Z in the model, +X is the character's left. Rotation values in the poses are offsets from the rest pose
// (arms and legs hang along -Y): -x swings a limb forward, +z on the left side (+x) lifts it out sideways, +x on the
// spine leans forward, +x on a lower leg bends the knee, -x on a lower arm bends the elbow.
// Bones the clips never key (HairA, HairB, CoatL, CoatR, Belly) are driven at run time: the hair and a tailcoat's or the
// creep's coat tails by the engine's SpringBone3D (the tails end in CoatL_end and CoatR_end), the belly by the game's
// spring code. A long coat (not the creep's) hangs on its own bone chains instead (Skirt<chain>_<bone>, five chains of
// three bones from the hips to the hem, each ending in an _end bone) that SpringBone3D moves in skirt mode: its cloth is
// weighted across the two nearest chains and down along them, nothing on the thighs.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Glb } from './gltf-writer.mjs';
import { SkinMesh, add, sub, mul, norm, cross } from './charmesh.mjs';
import { writeSet } from './texlib.mjs';
import { workwear } from './workwear.mjs';
import { pompDir, pompTA, pompEdge, pompHeight } from './pompadour.mjs';
import { faceParams, headModel, buildHead, shellGrid, hairCap, paintFace, paintEye, FACE_BONES, EXPRESSIONS, FACE_TARGETS, faceTargets } from './face.mjs';
const HEAD_GROUPS = ['face', 'lash'];
const HAIR_GROUPS = ['hairCard', 'pomadeCard', 'pomadeShell'];

const CARD_INWARD = process.env.BRAWLER_CARD_WINDING === 'inward';
const BRAWLER_PROP = process.env.BRAWLER_PROP; // the controls tests/brawler-heads.mjs must see fail: longneck (a tiny head on a long neck), balloon (an ellipsoid head a sixth of the body), stuckcoat (the creep's fronts stay on the body when his arms spread), stiffskirt (the fronts of his skirt do not go with his thighs), sack (the gut as a lump at the front), tanktop (the men in women's tank tops)
const OUT = process.env.BRAWLER_MODELS_OUT || join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models');
mkdirSync(OUT, { recursive: true });

// ── the skeleton: names and parents are fixed; translations come from each character's proportions ──
const COAT_BONES = ['L', 'R'].flatMap((sd) => ['Upper', 'Waist', 'Skirt', 'Grip', 'Hem'].map((n) => 'Coat' + n + sd));
// Each helper shares its driven bone's origin and parent. It carries
// the outside of the hinge without shortening the hand or foot chain.
const HINGES = {LowerLeg:'Patella',LowerArm:'Elbow',UpperArm:'Deltoid'};
const HELPERS = Object.values(HINGES).flatMap(n=>[n+'L',n+'R']);
const EYES = ['EyeL', 'EyeR'];
const bonesOf = (sp) => [...BONE_NAMES.filter((n) => sp.flashCoat || !COAT_BONES.includes(n)), ...(SKIRT_AT.has(sp.name) ? SKIRT_NAMES : sp.flashCoat || sp.outerKind === 'tailcoat' ? TAIL_ENDS : []), ...(sp.hero ? [...EYES,...HELPERS,'FingL3','FingR3'] : [])];
const BONE_NAMES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArmL', 'LowerArmL', 'HandL', 'UpperArmR', 'LowerArmR', 'HandR',
  'UpperLegL', 'LowerLegL', 'FootL', 'UpperLegR', 'LowerLegR', 'FootR', 'Belly', 'HairA', 'HairB', 'CoatL', 'CoatR',
  // the face (expressions; the game blinks the lids) and the hands (two finger bones curl all four fingers, and the thumb)
  ...FACE_BONES, 'FingL1', 'FingL2', 'ThumbL', 'FingR1', 'FingR2', 'ThumbR',
  // the creep's coat fronts, last so no other figure's joint numbers move and only he carries them (see coatPose)
  ...COAT_BONES];
const PARENT = { FingL3: 'FingL2', FingR3: 'FingR2', EyeL: 'Head', EyeR: 'Head', Hips: -1, Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck', UpperArmL: 'Chest', LowerArmL: 'UpperArmL', HandL: 'LowerArmL',
  UpperArmR: 'Chest', LowerArmR: 'UpperArmR', HandR: 'LowerArmR', UpperLegL: 'Hips', LowerLegL: 'UpperLegL', FootL: 'LowerLegL',
  UpperLegR: 'Hips', LowerLegR: 'UpperLegR', FootR: 'LowerLegR', Belly: 'Spine', HairA: 'Head', HairB: 'HairA', CoatL: 'Hips', CoatR: 'Hips',
  ...Object.fromEntries(FACE_BONES.map((n) => [n, 'Head'])), FingL1: 'HandL', FingL2: 'FingL1', ThumbL: 'HandL', FingR1: 'HandR', FingR2: 'FingR1', ThumbR: 'HandR',
  CoatUpperL: 'Chest', CoatWaistL: 'Hips', CoatSkirtL: 'UpperLegL', CoatGripL: 'UpperLegL', CoatHemL: 'UpperLegL', CoatUpperR: 'Chest', CoatWaistR: 'Hips', CoatSkirtR: 'UpperLegR', CoatGripR: 'UpperLegR', CoatHemR: 'UpperLegR' };
const HAND_BONES = ['FingL1', 'FingL2', 'ThumbL', 'FingR1', 'FingR2', 'ThumbR'];
// the coat tails' tips (a single-bone chain needs its end bone), and a long coat's skirt chains: chain 0 is one front edge,
// round the back to chain SKIRT_CHAINS - 1 at the other; after every other bone, so no joint number moves
const TAIL_ENDS = ['CoatL_end', 'CoatR_end'];
export const SKIRT_CHAINS = 5, SKIRT_BONES = 3;
const SKIRT_NAMES = [];
for (let i = 0; i < SKIRT_CHAINS; i++) for (let j = 0; j <= SKIRT_BONES; j++) {
  const n = 'Skirt' + i + (j < SKIRT_BONES ? '_' + j : '_end');
  PARENT[n] = j ? SKIRT_NAMES[SKIRT_NAMES.length - 1] : 'Hips';
  SKIRT_NAMES.push(n);
}
for (const [bone,helper] of Object.entries(HINGES))
  for (const side of ['L','R']) PARENT[helper+side] = PARENT[bone+side];
PARENT.CoatL_end = 'CoatL'; PARENT.CoatR_end = 'CoatR';
const BI = Object.fromEntries([...BONE_NAMES, ...TAIL_ENDS].map((n, i) => [n, i]));
const SKIRT_AT = new Map(); // character name -> each skirt bone's place (build() measures the coat)
const skirtBI = (n) => BONE_NAMES.length - COAT_BONES.length + SKIRT_NAMES.indexOf(n); // its joint number: a skirted figure has no creep's coat bones, and its chains stand where the tail ends would

// the noise seeds of a face, its eyes and its hair come from the name, or from `seed` ([length, first char code]) to keep
// a look fixed when a character is renamed
const seedLen = (sp) => sp.seed?.[0] ?? sp.name.length, seedChar = (sp) => sp.seed?.[1] ?? sp.name.charCodeAt(0);
/** per character bone translations (relative to the parent) */
function skeleton(sp) {
  const sw = shoulder(sp), hw = sp.hw ?? 0.1, HS = headScale(sp), al = sp.armLen ?? 1, ll = sp.legLen ?? 1;
  const hair = sp.hairRoot ?? [0, 0.17, -0.1];
  const T = {
    Hips: [0, 0.97 * ll + 0.03 * (1 - ll), 0], Spine: [0, 0.12, 0], Chest: [0, 0.2, 0], Neck: [0, 0.24, 0], Head: [0, neckDrop(sp), 0],
    UpperArmL: [sw, 0.17, 0], LowerArmL: [0, -0.28 * al, 0], HandL: [0, -0.26 * al, 0],
    UpperArmR: [-sw, 0.17, 0], LowerArmR: [0, -0.28 * al, 0], HandR: [0, -0.26 * al, 0],
    UpperLegL: [hw, -0.06, 0], LowerLegL: [0, -0.44 * ll, 0], FootL: [0, -0.43 * ll, 0],
    UpperLegR: [-hw, -0.06, 0], LowerLegR: [0, -0.44 * ll, 0], FootR: [0, -0.43 * ll, 0],
    Belly: [0, 0.0, 0.1], HairA: [hair[0], hair[1] * HS, hair[2] * HS], HairB: [0, -0.15, -0.03], CoatL: [0.11, -0.04, -0.1], CoatR: [-0.11, -0.04, -0.1],
  };
  if (sp.hairB) T.HairB = sp.hairB;
  for (const [sd, sx] of [['L', 1], ['R', -1]]) { // the front edge from the lapel down as far as the open arm reaches: that much of the coat is what the hand holds
    const yChest = T.Hips[1] + T.Spine[1] + T.Chest[1], yThigh = T.Hips[1] + T['UpperLeg' + sd][1], xT = T['UpperLeg' + sd][0], P = [sx * COAT_EDGE.top[0], 0.2, COAT_EDGE.top[1]], wr = sub(gripOf(T, FLASH_OPEN, sd), P);
    const dx = sx * COAT_EDGE.hold[0] - P[0], dz = COAT_EDGE.hold[1] - P[2], yG = yChest + P[1] - Math.sqrt(Math.max(0.01, dot3(wr, wr) - dx * dx - dz * dz));
    T['CoatUpper' + sd] = P; T['CoatWaist' + sd] = [sx * COAT_EDGE.hold[0], 0.07, COAT_EDGE.hold[1]];
    T['CoatGrip' + sd] = T['CoatSkirt' + sd] = [sx * COAT_EDGE.hold[0] - xT, yG - yThigh, COAT_EDGE.hold[1]]; T['CoatHem' + sd] = [sx * COAT_EDGE.hold[0] - xT, T['LowerLeg' + sd][1], COAT_EDGE.hold[1]];
  }
  const world = {};
  const body = BONE_NAMES.filter((n) => T[n]);
  for (const n of body) { const p = PARENT[n] === -1 ? [0, 0, 0] : world[PARENT[n]]; world[n] = add(p, T[n]); }
  // the face bones sit where the sculpted head puts its features; the hand bones at the knuckles and the thumb
  const M = headOf(sp, world);
  for (const n of FACE_BONES) world[n] = M.bones[n];
  if (sp.hero) for (const side of ['L','R']) {
    for (const [bone,helper] of Object.entries(HINGES)) {
      world[helper+side] = world[bone+side];
      T[helper+side] = T[bone+side];
    }
    world['Eye'+side] = M.E[side].c;
    T['Eye'+side] = sub(M.E[side].c, world.Head);
  }
  for (const sx of [1, -1]) {
    const sd = sx > 0 ? 'L' : 'R', h = handGeom(sp, sx, world);
    if (sp.hero) {
      const end = 'Fing'+sd+'3';
      T[end] = [-sx*.002*h.s,-.027*h.s,0];
      world[end] = add(h.k2,T[end]);
    }
    world['Fing' + sd + '1'] = h.k1; world['Fing' + sd + '2'] = h.k2; world['Thumb' + sd] = h.tb;
  }
  for (const n of BONE_NAMES) if (!T[n]) T[n] = sub(world[n], world[PARENT[n]]);
  for (const sd of ['L', 'R']) { world['Coat' + sd + '_end'] = add(world['Coat' + sd], [0, -0.36, -0.02]); T['Coat' + sd + '_end'] = [0, -0.36, -0.02]; } // the tails' length (the old spring's)
  if (SKIRT_AT.has(sp.name)) for (const [n, p] of Object.entries(SKIRT_AT.get(sp.name))) { world[n] = p; T[n] = sub(p, world[PARENT[n]]); }
  return { T, world, M };
}

/** the natural hairline: the ring height t at loft angle a (PI/2 the front): the forehead, the corners at the temples, a sideburn in front of the
 *  ear, up over the ear, down behind it to the nape. h: forehead height, recede: how far back the corners go */
export function hairlineEdge(a, h = 0.56, recede = 0.08) {
  let d = Math.abs(a - PI / 2); if (d > PI) d = 2 * PI - d;
  const f = curve([[0, h], [0.3, h + 0.015], [0.62, h + recede], [0.84, h - 0.08 + recede], [1.08, 0.2], [1.28, -0.06], [1.42, -0.04], [1.62, 0.2], [1.92, 0.2], [2.2, -0.16], [2.6, -0.34], [PI, -0.4]]);
  return f(d);
}
/** the head: size, envelope rings (hats and hair are built on the same rings) and the sculpted face model */
// Real proportions, checked by tools/check-heads.mjs: a figure is sp.heads head heights tall (about 7.5), so the head is solved from the body.
const neckDrop = (sp) => (BRAWLER_PROP === 'longneck' ? 0.12 : 0.08 - (sp.neckShort ?? 0) - 0.05 * Math.max(0, (sp.neck ?? 1) - 1));
const headScale = (sp) => {
  const ll = sp.legLen ?? 1, yHd = 0.97 * ll + 0.03 * (1 - ll) + 0.12 + 0.2 + 0.24 + neckDrop(sp), h = 0.142 * (sp.skull?.h ?? 1), n = BRAWLER_PROP === 'longneck' ? 8.6 : BRAWLER_PROP === 'balloon' ? 6 : sp.heads ?? 7.5;
  return yHd / (n * 2 * h - 0.125 - h); // stature = the Head joint + 0.125 HS + h HS = n * 2 h HS
};
/** the shoulder joint's reach: the figure over the deltoids is sp.shoulders head heights across (men about 2.25, women less, big men up to 2.6) */
const armRadius = (sp) => 0.05 * (sp.arm ?? 1) * 0.86 * (0.8 + 0.2 * (sp.width ?? 1));
const shoulder = (sp) => { const H = 2 * 0.142 * (sp.skull?.h ?? 1) * headScale(sp); return (BRAWLER_PROP === 'longneck' ? 2.9 : sp.shoulders ?? 2.25) * H / 2 - armRadius(sp) * 1.3 - 0.016; };
/** a smooth curve through [t, value] points, t rising (Catmull-Rom tangents, flat past the ends) */
function curve(pts) {
  return (t) => {
    let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)], h = c[0] - b[0], u = Math.max(0, Math.min(1, (t - b[0]) / h));
    const m0 = ((c[1] - a[1]) / Math.max(1e-6, c[0] - a[0])) * h, m1 = ((d[1] - b[1]) / Math.max(1e-6, d[0] - b[0])) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m1;
  };
}
// the skull's defaults: w, h, d its overall width, height and depth; slope how far the forehead leans back; occ the back of the
// skull; chin the chin's width, chinZ how far forward it comes; cheek and temple the cheekbones and temples (per character in SPECS skull)
const SKULL = { w: 1, h: 1, d: 1, slope: 0.5, occ: 1, chin: 1, chinZ: 1, cheek: 1, temple: 1 };
const HEADS = new Map();
function headOf(sp, world) {
  if (HEADS.has(sp.name)) return HEADS.get(sp.name);
  const HS = headScale(sp), yHd = world.Head[1];
  const hc = [0, yHd + 0.125 * HS, (sp.hero ? 0.032 : 0.008) * HS];
  const K = { ...SKULL, ...sp.skull, jaw: sp.skull?.jaw ?? 0.72 + 0.28 * (sp.jaw ?? 1) };
  const R = 0.104 * HS * K.w, HY = 0.142 * HS * K.h, RZ = HY * 0.85 * K.d; // about 7.5 to 8 heads to the body, as long as it is wide and deep as a person's
  const crownZ = -0.03;
  // a skull is not an ellipsoid. Three outlines, in head units up the head (t: -1 under the chin, +1 the crown): how wide it is
  // seen from the front (parietals, temples, cheekbones, the jaw's angle, a chin with a width), where its front runs seen from
  // the side (forehead, brow, face plane, chin), and its back (the occiput, in to the nape, along under the jaw to the chin)
  const wide = curve([[-1, 0.2], [-0.95, 0.28 * K.chin], [-0.85, 0.42 * K.chin], [-0.7, 0.62 * K.jaw], [-0.5, 0.8 * K.jaw], [-0.3, 0.88 + 0.03 * K.jaw], [-0.12, 0.94 * K.cheek], [0.05, 0.94 * K.temple], [0.22, 0.97], [0.42, 1.0], [0.62, 1.0], [1, 0.96]]);
  const front = curve([[-1, 0.4 * K.chinZ], [-0.97, 0.52 * K.chinZ], [-0.88, 0.64 * K.chinZ], [-0.75, 0.67], [-0.58, 0.72], [-0.4, 0.74], [-0.2, 0.74], [0.03, 0.76], [0.2, 0.84], [0.35, 0.82 - 0.05 * K.slope], [0.55, 0.76 - 0.1 * K.slope], [0.75, 0.62 - 0.1 * K.slope], [0.9, 0.38 - 0.05 * K.slope], [1, crownZ]]);
  const rear = curve([[-1, 0.4 * K.chinZ], [-0.9, 0.08], [-0.75, -0.16], [-0.6, -0.36], [-0.45, -0.54], [-0.3, -0.66], [-0.1, -0.8], [0.1, -0.9 * K.occ], [0.25, -0.93 * K.occ], [0.5, -0.88 * K.occ], [0.75, -0.7], [0.9, -0.42], [1, crownZ]]);
  const ring = BRAWLER_PROP === 'balloon' ? (t, k = 1, add2 = 0) => { const s0 = Math.sqrt(Math.max(0, 1 - t * t)); return { c: [0, hc[1] + HY * t, hc[2]], U: [1, 0, 0], V: [0, 0, 1], ru: Math.max(0.002, R * 1.06 * s0 * k + add2), rv: Math.max(0.002, RZ * 1.1 * s0 * k + add2), e: 2.3 }; } : (t, k = 1, add2 = 0) => {
    t = Math.max(-1, Math.min(1, t));
    const cap = t > 0 ? Math.sqrt(Math.max(0, 1 - t ** 4)) : Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 12));
    const zf = front(t) * HY, zb = rear(t) * HY, cz = hc[2] + (zf + zb) / 2 * (K.d), rz = Math.abs(zf - zb) / 2 * K.d;
    return { c: [0, hc[1] + HY * t, cz], U: [1, 0, 0], V: [0, 0, 1], ru: Math.max(0.002, R * wide(t) * cap * k + add2), rv: Math.max(0.002, rz * k + add2), e: lerp(2.2, 2.5 + 0.5 * (K.jaw - 1), ss(0.3, -0.3, t)) };
  };
  const features = faceParams(sp.face);
  if (sp.hero) {
    // The lids, eyeball and underlying bone all follow the same landmarks.
    // Keep the opening within the 0.74 rad travel of the blink morph.
    features.eyeR *= sp.shades ? 1 : 1.09;
    features.lidUp += .026;
    features.lidLow += .04;
    features.prot -= .019;
    features.eyeX -= .003;
    features.browTilt *= .87;
    features.browThick *= .9;
    features.socket *= .84;
    features.tm = -.555;
    features.mw *= sp.name === 'mika' ? 1.08 : 1.045;
    features.relax = sp.face?.relax ?? .96;
    features.naso *= .8;
  }
  if (['mika','dolly','matron'].includes(sp.name)) {
    features.softMouth = true;
    features.browThick *= sp.name === 'mika' ? .55 : .63;
    features.naso *= .4;
  }
  const M = headModel({ name: sp.name, depth: K.d, hc, R, RZ, HY, HS, ring }, features);
  HEADS.set(sp.name, M);
  return M;
}
/** hand layout: palm, knuckle line (first finger bone), middle joints (second finger bone), thumb root */
function handGeom(sp, sx, world) {
  const H = world['Hand' + (sx > 0 ? 'L' : 'R')], s = (sp.hand ?? 1.35) * 0.8 * (sp.gloves ? 1.06 : 1);
  const hx = H[0] + sx * 0.002, hy = H[1], ky = hy - 0.078 * s, kx = hx - sx * 0.004 * s;
  return { s, hx, hy, k1: [kx, ky, 0], k2: [kx, ky - 0.042 * s, 0], tb: [hx - sx * (sp.hero ? .021 : .016) * s, hy - .024 * s, (sp.hero ? .04 : .03) * s] };
}

// ── poses and clips ─────────────────────────────────────────────────────
const merge = (...ps) => {
  const out = {};
  for (const p of ps) for (const [k, v] of Object.entries(p)) out[k] = { ...(out[k] || {}), ...v };
  return out;
};
const lerp = (a, b, t) => a + (b - a) * t;
const lerpPose = (a, b, t) => {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const A = a[k] || {}, B = b[k] || {}, o = {};
    for (const f of ['r', 'p']) {
      if (!A[f] && !B[f]) continue;
      const x = A[f] || [0, 0, 0], y = B[f] || [0, 0, 0];
      o[f] = [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)];
    }
    out[k] = o;
  }
  return out;
};
const EASE = {
  io: (u) => u * u * (3 - 2 * u),
  out: (u) => 1 - Math.pow(1 - u, 3), // a snap: most of the move in the first frames
  in: (u) => u * u * u,
  back: (u) => { const c = 1.9; const v = u - 1; return 1 + (c + 1) * v * v * v + c * v * v; }, // overshoot then settle
  lin: (u) => u,
};
/** keyframes [[t, pose, ease], ...]: the ease shapes the move INTO that key */
const keyed = (keys) => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b, e] = keys[i];
      const u = (t - t0) / (t1 - t0);
      return lerpPose(a, b, (EASE[e] || EASE.io)(u));
    }
  }
  return keys[keys.length - 1][1];
};
const S = Math.sin, C = Math.cos, PI = Math.PI;
const REST = {};
// a boxer's guard: fists up by the chin, elbows in, knees soft, weight on the balls of the feet
const GUARD = {
  Hips: { p: [0, -0.07, 0], r: [0, 0.18, 0] }, Spine: { r: [0.12, -0.08, 0] }, Chest: { r: [0.06, -0.1, 0] }, Neck: { r: [-0.04, 0, 0] }, Head: { r: [-0.06, 0.05, 0] },
  UpperArmL: { r: [-0.55, -0.15, 0.32] }, LowerArmL: { r: [-2.15, 0, 0] }, HandL: { r: [0.2, 0, 0] },
  UpperArmR: { r: [-0.75, 0.15, -0.25] }, LowerArmR: { r: [-2.25, 0, 0] }, HandR: { r: [0.2, 0, 0] },
  UpperLegL: { r: [-0.38, -0.1, 0.1] }, LowerLegL: { r: [0.5, 0, 0] }, FootL: { r: [-0.1, 0.1, 0] },
  UpperLegR: { r: [0.22, -0.2, -0.12] }, LowerLegR: { r: [0.45, 0, 0] }, FootR: { r: [-0.25, 0.2, 0] },
};
const G = (o) => merge(GUARD, o);

/** the riot guard carries his shield on the left forearm (the game hangs the shield model on LowerArmL): in every clip
 * but the falls the forearm stands upright in front of the chest, the elbow forward and in, so the shield (its face out
 * of the back of the forearm) covers the body with the viewport at the eyes. His shove (punch2, the bash) drives the
 * forearm forward still upright instead of the cross's straight arm, which laid the shield flat. */
const SHIELD_FREE = ['knockdown', 'down', 'dead', 'thrown', 'getup', 'getup_prone', 'grabbed'];
const SHIELD_CARRY = { UpperArmL: { r: [-0.8, -0.55, -0.1] }, LowerArmL: { r: [-2.1, 0, 0] }, HandL: { r: [0, 0, 0] } };
const SHIELD_SHOVE = { UpperArmL: { r: [-1.25, -0.55, -0.1] }, LowerArmL: { r: [-1.65, 0, 0] }, HandL: { r: [0, 0, 0] } };
// the baton hand: low at his right side, the forearm forward and down, so the baton (game side, in the right fist) points
// up and forward past the shield's edge instead of the fist punching through the shield from behind
const BATON_ARM = { UpperArmR: { r: [0.15, 0.1, -0.12] }, LowerArmR: { r: [-0.95, 0, 0] }, HandR: { r: [0.1, 0, 0] } };
function shieldArm(sp, name, t, pose) {
  if (!sp.shield || SHIELD_FREE.includes(name)) return pose;
  pose = { ...pose, ...BATON_ARM };
  let k = 0;
  if (name === 'punch2') k = t < 0.1 ? -0.4 * (t / 0.1) : t < 0.17 ? lerp(-0.4, 1, EASE.out((t - 0.1) / 0.07)) : t < 0.32 ? 1 : lerp(1, 0, EASE.io(Math.min(1, (t - 0.32) / 0.13)));
  const arm = lerpPose(SHIELD_CARRY, SHIELD_SHOVE, k);
  return { ...pose, ...arm };
}
/** clip definitions: name, length, loop, pose(t seconds) */
const CLIPS = [];
const clip = (name, len, loop, pose, only) => CLIPS.push({ name, len, loop, pose, only }); // only: the characters that carry it (default every one)

// idles: breathing and a weight shift; a neck roll; a bouncing boxer
clip('idle', 2.4, true, (t) => {
  const w = (t / 2.4) * PI * 2, b = S(w * 2), sh = S(w);
  return G({
    Hips: { p: [sh * 0.018, -0.07 + b * 0.008, 0], r: [0, 0.18, sh * 0.03] }, Spine: { r: [0.12 - b * 0.015, -0.08, -sh * 0.02] },
    Chest: { r: [0.06 - b * 0.03, -0.1, -sh * 0.015] }, Head: { r: [-0.06 + b * 0.02, 0.05 + S(w + 1) * 0.08, 0] },
    UpperArmL: { r: [-0.55 + b * 0.05, -0.15, 0.32] }, UpperArmR: { r: [-0.75 - b * 0.05, 0.15, -0.25] },
    LowerArmL: { r: [-2.15 - b * 0.06, 0, 0] }, LowerArmR: { r: [-2.25 + b * 0.06, 0, 0] },
    UpperLegL: { r: [-0.38, -0.1, 0.1 - sh * 0.03] }, UpperLegR: { r: [0.22, -0.2, -0.12 - sh * 0.03] },
  });
});
// Solo character select. The first glance lands before the head catches up.
clip('idle_portrait', 3.6, true, () => G({}), ['rook','mika','jet','dolly']);
clip('idle2', 2.0, true, keyed([
  [0, GUARD],
  [0.4, G({ Chest: { r: [-0.12, -0.1, 0] }, Head: { r: [0.1, 0, 0.35] }, UpperArmL: { r: [-0.35, -0.15, 0.45] }, UpperArmR: { r: [-0.4, 0.15, -0.45] }, LowerArmL: { r: [-1.7, 0, 0] }, LowerArmR: { r: [-1.7, 0, 0] } })],
  [0.9, G({ Chest: { r: [-0.15, -0.1, 0] }, Head: { r: [0.1, 0, -0.35] }, UpperArmL: { r: [-0.35, -0.15, 0.45] }, UpperArmR: { r: [-0.4, 0.15, -0.45] }, LowerArmL: { r: [-1.7, 0, 0] }, LowerArmR: { r: [-1.7, 0, 0] } }), 'io'],
  [1.25, G({ Chest: { r: [-0.08, -0.1, 0] }, Head: { r: [-0.2, 0, 0] }, Spine: { r: [0.05, -0.08, 0] } }), 'io'],
  [2.0, GUARD, 'io']]));
clip('idle3', 0.8, true, (t) => {
  const w = (t / 0.8) * PI * 2, b = Math.abs(S(w)), s2 = S(w);
  return G({
    Hips: { p: [0, -0.07 + b * 0.03, 0], r: [0, 0.18, 0] }, Chest: { r: [0.06 + b * 0.04, -0.1 + s2 * 0.06, 0] }, Head: { r: [-0.06 - b * 0.03, 0.05, 0] },
    UpperArmL: { r: [-0.55 - b * 0.08, -0.15, 0.32] }, UpperArmR: { r: [-0.75 + b * 0.06, 0.15, -0.25] },
    LowerLegL: { r: [0.5 - b * 0.25, 0, 0] }, LowerLegR: { r: [0.45 - b * 0.25, 0, 0] }, FootL: { r: [-0.1 + b * 0.25, 0.1, 0] }, FootR: { r: [-0.25 + b * 0.25, 0.2, 0] },
  });
});

// locomotion: per leg phase f (0 heel strike, 0.5 toe off), stance and swing shaped separately
function legPose(f, run) {
  const st = f < (run ? 0.38 : 0.5);
  let hip, knee, foot;
  if (st) {
    const u = f / (run ? 0.38 : 0.5);
    hip = lerp(run ? -0.6 : -0.42, run ? 0.55 : 0.35, u);
    knee = (run ? 0.35 : 0.08) + (run ? 0.35 : 0.18) * S(u * PI);
    foot = u < 0.2 ? lerp(-0.3, 0, u / 0.2) : u > 0.75 ? lerp(0, run ? 0.6 : 0.45, (u - 0.75) / 0.25) : 0;
  } else {
    const u = (f - (run ? 0.38 : 0.5)) / (run ? 0.62 : 0.5);
    hip = lerp(run ? 0.55 : 0.35, run ? -0.75 : -0.42, EASE.io(u)) + (run ? -0.25 * S(u * PI) : 0);
    knee = (run ? 0.35 : 0.08) + (run ? 1.9 : 1.05) * Math.pow(S(Math.min(1, u * 1.25) * PI), 1.2) * (u < 0.8 ? 1 : 1 - (u - 0.8) / 0.4);
    foot = lerp(0.3, -0.2, u);
  }
  return { hip, knee, foot };
}
const walkPose = (t, period, run) => {
  const f = (t / period) % 1, L = legPose(f, run), R = legPose((f + 0.5) % 1, run);
  const ph = f * PI * 2, bob = C(ph * 2);
  return merge(run ? GUARD : REST, {
    Hips: { p: [0, (run ? -0.06 : -0.015) - bob * (run ? 0.03 : 0.018), 0], r: [0, S(ph) * (run ? 0.14 : 0.1), S(ph) * 0.04] },
    Spine: { r: [run ? 0.22 : 0.04, -S(ph) * 0.08, -S(ph) * 0.03] }, Chest: { r: [run ? 0.06 : 0, -S(ph) * (run ? 0.2 : 0.14), 0] },
    Head: { r: [run ? -0.15 : -0.02, S(ph) * 0.1, 0] },
    UpperLegL: { r: [L.hip, 0, 0.04] }, LowerLegL: { r: [L.knee, 0, 0] }, FootL: { r: [L.foot, 0, 0] },
    UpperLegR: { r: [R.hip, 0, -0.04] }, LowerLegR: { r: [R.knee, 0, 0] }, FootR: { r: [R.foot, 0, 0] },
    UpperArmL: { r: [S(ph) * (run ? 0.85 : 0.5) + (run ? -0.3 : 0), 0, run ? 0.2 : 0.14] }, LowerArmL: { r: [-(run ? 1.7 : 0.35) - Math.max(0, -S(ph)) * 0.4, 0, 0] },
    UpperArmR: { r: [-S(ph) * (run ? 0.85 : 0.5) + (run ? -0.3 : 0), 0, run ? -0.2 : -0.14] }, LowerArmR: { r: [-(run ? 1.7 : 0.35) - Math.max(0, S(ph)) * 0.4, 0, 0] },
  });
};
clip('sidestep', 1, true, t => walkPose(t, 1, false));
clip('shuffle', 1, true, t => walkPose(t, 1, false));
clip('walk', 1, true, (t) => {
  const p = walkPose(t, 1, false);
  // a little swagger: shoulders roll with the step, fists stay loose
  return merge(p, { HandL: { r: [0.15, 0, 0] }, HandR: { r: [0.15, 0, 0] } });
});
clip('run', 0.62, true, (t) => walkPose(t, 0.62, true));

// strikes: anticipation (wind up), a snap into the hit (ease out), overshoot, then a settle back to guard
const JAB_EXT = G({ Hips: { p: [0, -0.1, 0.12], r: [0, -0.25, 0] }, Spine: { r: [0.16, 0.3, 0] }, Chest: { r: [0.1, 0.42, 0] }, Head: { r: [0.0, -0.3, 0] },
  UpperArmR: { r: [-1.55, 0.05, -0.08] }, LowerArmR: { r: [-0.08, 0, 0] }, HandR: { r: [0, 0, 0] }, UpperArmL: { r: [-0.7, -0.15, 0.25] }, LowerArmL: { r: [-2.3, 0, 0] },
  UpperLegL: { r: [-0.7, -0.1, 0.12] }, LowerLegL: { r: [0.75, 0, 0] }, UpperLegR: { r: [0.4, -0.2, -0.12] }, LowerLegR: { r: [0.2, 0, 0] } });
clip('punch1', 0.42, false, keyed([
  [0, GUARD],
  [0.09, G({ Hips: { p: [0, -0.1, -0.04], r: [0, 0.3, 0] }, Spine: { r: [0.14, -0.25, 0] }, Chest: { r: [0.08, -0.32, 0] }, UpperArmR: { r: [-0.55, 0.3, -0.35] }, LowerArmR: { r: [-2.45, 0, 0] } })],
  [0.15, JAB_EXT, 'out'],
  [0.2, merge(JAB_EXT, { Chest: { r: [0.12, 0.5, 0] }, Head: { r: [0.04, -0.36, 0] } }), 'io'],
  [0.29, JAB_EXT, 'io'],
  [0.42, GUARD, 'io']]));
const CROSS_EXT = G({ Hips: { p: [0, -0.1, 0.14], r: [0, 0.55, 0] }, Spine: { r: [0.16, -0.35, 0] }, Chest: { r: [0.1, -0.5, 0] }, Head: { r: [0.0, 0.32, 0] },
  UpperArmL: { r: [-1.55, -0.05, 0.08] }, LowerArmL: { r: [-0.08, 0, 0] }, HandL: { r: [0, 0, 0] }, UpperArmR: { r: [-0.85, 0.2, -0.2] }, LowerArmR: { r: [-2.4, 0, 0] },
  UpperLegR: { r: [0.35, -0.3, -0.12] }, LowerLegR: { r: [0.3, 0, 0] }, FootR: { r: [0.45, 0.3, 0] } });
clip('punch2', 0.45, false, keyed([
  [0, GUARD],
  [0.1, G({ Hips: { p: [0, -0.11, -0.05], r: [0, 0.05, 0] }, Spine: { r: [0.14, 0.2, 0] }, Chest: { r: [0.08, 0.32, 0] }, UpperArmL: { r: [-0.45, -0.3, 0.4] }, LowerArmL: { r: [-2.45, 0, 0] } })],
  [0.17, CROSS_EXT, 'out'],
  [0.23, merge(CROSS_EXT, { Chest: { r: [0.14, -0.6, 0] }, Spine: { r: [0.2, -0.42, 0] } }), 'io'],
  [0.32, CROSS_EXT, 'io'],
  [0.45, GUARD, 'io']]));
const UPPER_TOP = G({ Hips: { p: [0, 0.06, 0.1], r: [0, 0.2, 0] }, Spine: { r: [-0.3, 0.25, 0] }, Chest: { r: [-0.3, 0.35, 0] }, Head: { r: [-0.35, -0.2, 0] },
  UpperArmR: { r: [-2.9, 0, -0.15] }, LowerArmR: { r: [-0.5, 0, 0] }, UpperArmL: { r: [-0.2, 0, 0.55] }, LowerArmL: { r: [-1.2, 0, 0] },
  UpperLegL: { r: [-0.15, 0, 0.1] }, LowerLegL: { r: [0.15, 0, 0] }, FootL: { r: [0.45, 0, 0] }, UpperLegR: { r: [0.25, 0, -0.1] }, LowerLegR: { r: [0.6, 0, 0] }, FootR: { r: [0.6, 0, 0] } });
clip('finisher', 0.7, false, keyed([
  [0, GUARD],
  [0.2, G({ Hips: { p: [0, -0.3, -0.04], r: [0, 0.35, 0] }, Spine: { r: [0.45, -0.3, 0] }, Chest: { r: [0.15, -0.3, 0] }, UpperArmR: { r: [0.35, 0, -0.2] }, LowerArmR: { r: [-1.0, 0, 0] },
    UpperLegL: { r: [-1.0, 0, 0.12] }, LowerLegL: { r: [1.35, 0, 0] }, UpperLegR: { r: [0.5, 0, -0.1] }, LowerLegR: { r: [1.1, 0, 0] } }), 'io'],
  [0.31, UPPER_TOP, 'out'],
  [0.38, merge(UPPER_TOP, { Chest: { r: [-0.4, 0.45, 0] }, Head: { r: [-0.45, -0.25, 0] } }), 'io'],
  [0.5, UPPER_TOP, 'io'],
  [0.7, GUARD, 'io']]));
const KICK_EXT = G({ Hips: { p: [0, -0.1, 0.05], r: [0, -0.2, 0] }, Spine: { r: [-0.25, 0, 0] }, Chest: { r: [-0.15, 0.1, 0] }, Head: { r: [0.25, 0, 0] },
  UpperLegR: { r: [-1.6, 0, -0.1] }, LowerLegR: { r: [0.1, 0, 0] }, FootR: { r: [0.5, 0, 0] }, UpperLegL: { r: [0.15, 0, 0.1] }, LowerLegL: { r: [0.35, 0, 0] },
  UpperArmL: { r: [-0.3, 0, 0.75] }, LowerArmL: { r: [-1.2, 0, 0] }, UpperArmR: { r: [0.4, 0, -0.5] }, LowerArmR: { r: [-1.4, 0, 0] } });
clip('kick', 0.55, false, keyed([
  [0, GUARD],
  [0.13, G({ Hips: { p: [0, -0.1, -0.05], r: [0, 0.0, 0] }, Spine: { r: [-0.1, 0, 0] }, UpperLegR: { r: [-1.45, 0, -0.1] }, LowerLegR: { r: [2.0, 0, 0] }, FootR: { r: [0.3, 0, 0] }, UpperLegL: { r: [0.1, 0, 0.1] }, LowerLegL: { r: [0.45, 0, 0] } })],
  [0.21, KICK_EXT, 'out'],
  [0.27, merge(KICK_EXT, { UpperLegR: { r: [-1.75, 0, -0.1] }, Spine: { r: [-0.32, 0, 0] } }), 'io'],
  [0.37, KICK_EXT, 'io'],
  [0.45, G({ UpperLegR: { r: [-1.2, 0, -0.1] }, LowerLegR: { r: [1.7, 0, 0] } }), 'io'],
  [0.55, GUARD, 'io']]));
// Hero leg paths are solved in fighterPose. NPC kicks keep the original keys.
for (const [name,ticks] of [['dashkick',34],['stomp',30],['launcher',38],['backfist',24]])
  clip(name, ticks/60, false, () => GUARD, ['rook','mika','jet','dolly']);
const FLY = G({ Hips: { p: [0, 0, 0], r: [-0.2, 0, 0] }, Spine: { r: [-0.35, 0, 0] }, Chest: { r: [-0.2, 0, 0] }, Head: { r: [0.3, 0, 0] },
  UpperLegR: { r: [-1.6, 0, -0.1] }, LowerLegR: { r: [0.05, 0, 0] }, FootR: { r: [0.5, 0, 0] }, UpperLegL: { r: [-0.3, 0, 0.1] }, LowerLegL: { r: [1.9, 0, 0] },
  UpperArmL: { r: [-0.6, 0, 1.0] }, UpperArmR: { r: [0.3, 0, -1.0] }, LowerArmL: { r: [-0.8, 0, 0] }, LowerArmR: { r: [-0.8, 0, 0] } });
clip('airreturn', 7/60, false, () => GUARD, ['rook','mika','jet','dolly']);
clip('dropkick', 8/60, false, () => GUARD, ['rook','mika','jet','dolly']);
clip('land', 19/60, false, () => GUARD, ['rook','mika','jet','dolly']);
clip('jumpkick', 0.8, false, keyed([
  [0, G({ Hips: { p: [0, -0.18, 0] }, UpperLegL: { r: [-0.7, 0, 0.1] }, LowerLegL: { r: [1.2, 0, 0] }, UpperLegR: { r: [-0.7, 0, -0.1] }, LowerLegR: { r: [1.2, 0, 0] } })],
  [0.1, G({ UpperLegL: { r: [-1.2, 0, 0.1] }, LowerLegL: { r: [2.0, 0, 0] }, UpperLegR: { r: [-1.3, 0, -0.1] }, LowerLegR: { r: [2.0, 0, 0] }, Spine: { r: [0.3, 0, 0] } }), 'out'],
  [0.2, FLY, 'out'],
  [0.6, merge(FLY, { UpperLegR: { r: [-1.5, 0, -0.1] }, Spine: { r: [-0.3, 0, 0] } })],
  [0.8, G({ Hips: { p: [0, -0.15, 0] }, UpperLegL: { r: [-0.6, 0, 0.1] }, LowerLegL: { r: [1.0, 0, 0] } })]]));
clip('jump', 0.8, false, keyed([
  [0, G({ Hips: { p: [0, -0.22, 0] }, Spine: { r: [0.35, 0, 0] }, UpperLegL: { r: [-0.9, 0, 0.1] }, LowerLegL: { r: [1.5, 0, 0] }, UpperLegR: { r: [-0.9, 0, -0.1] }, LowerLegR: { r: [1.5, 0, 0] }, UpperArmL: { r: [0.5, 0, 0.3] }, UpperArmR: { r: [0.5, 0, -0.3] } })],
  [0.18, G({ Spine: { r: [-0.1, 0, 0] }, UpperArmL: { r: [-1.4, 0, 0.6] }, UpperArmR: { r: [-1.4, 0, -0.6] }, LowerArmL: { r: [-0.6, 0, 0] }, LowerArmR: { r: [-0.6, 0, 0] }, UpperLegL: { r: [-0.2, 0, 0.1] }, LowerLegL: { r: [0.3, 0, 0] }, UpperLegR: { r: [0.15, 0, -0.1] }, LowerLegR: { r: [0.6, 0, 0] }, FootL: { r: [0.5, 0, 0] }, FootR: { r: [0.5, 0, 0] } }), 'out'],
  [0.45, G({ UpperLegL: { r: [-1.0, 0, 0.1] }, LowerLegL: { r: [1.6, 0, 0] }, UpperLegR: { r: [-0.6, 0, -0.1] }, LowerLegR: { r: [1.3, 0, 0] }, UpperArmL: { r: [-0.4, 0, 0.9] }, UpperArmR: { r: [-0.4, 0, -0.9] } })],
  [0.8, G({ Hips: { p: [0, -0.2, 0] }, Spine: { r: [0.3, 0, 0] }, UpperLegL: { r: [-0.7, 0, 0.1] }, LowerLegL: { r: [1.2, 0, 0] }, UpperLegR: { r: [-0.5, 0, -0.1] }, LowerLegR: { r: [1.1, 0, 0] } })]]));

// grabs: the grabber holds the victim in front; knees; a throw over the shoulder; the victim struggles
const HOLD = G({ Hips: { p: [0, -0.12, 0] }, Spine: { r: [0.25, 0, 0] }, Chest: { r: [0.1, 0, 0] }, UpperArmL: { r: [-1.3, 0, 0.15] }, LowerArmL: { r: [-1.0, 0, 0] }, UpperArmR: { r: [-1.3, 0, -0.15] }, LowerArmR: { r: [-1.0, 0, 0] } });
clip('grab', 0.9, true, (t) => { const b = S((t / 0.9) * PI * 2); return merge(HOLD, { Chest: { r: [0.1 + b * 0.04, b * 0.06, 0] }, UpperArmL: { r: [-1.3 + b * 0.06, 0, 0.15] }, UpperArmR: { r: [-1.3 - b * 0.06, 0, -0.15] } }); });
clip('knee', 0.5, false, keyed([
  [0, HOLD],
  [0.08, merge(HOLD, { Hips: { p: [0, -0.1, -0.06] }, Spine: { r: [0.1, 0, 0] }, UpperLegR: { r: [0.3, 0, -0.1] }, LowerLegR: { r: [0.8, 0, 0] } })],
  [0.16, merge(HOLD, { Hips: { p: [0, -0.06, 0.06] }, Spine: { r: [0.45, 0, 0] }, UpperArmL: { r: [-1.0, 0, 0.15] }, UpperArmR: { r: [-1.0, 0, -0.15] }, UpperLegR: { r: [-1.75, 0, -0.1] }, LowerLegR: { r: [1.9, 0, 0] }, FootR: { r: [0.5, 0, 0] } }), 'out'],
  [0.26, merge(HOLD, { Spine: { r: [0.4, 0, 0] }, UpperLegR: { r: [-1.5, 0, -0.1] }, LowerLegR: { r: [1.9, 0, 0] } }), 'io'],
  [0.5, HOLD, 'io']]));
clip('throw', 0.7, false, keyed([
  [0, HOLD],
  [0.25, G({ Hips: { p: [0, -0.18, -0.05] }, Spine: { r: [-0.4, 0, 0] }, Chest: { r: [-0.3, 0, 0] }, Head: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-2.8, 0, 0.15] }, LowerArmL: { r: [-0.3, 0, 0] }, UpperArmR: { r: [-2.8, 0, -0.15] }, LowerArmR: { r: [-0.3, 0, 0] }, UpperLegL: { r: [-0.5, 0, 0.12] }, LowerLegL: { r: [0.9, 0, 0] }, UpperLegR: { r: [-0.5, 0, -0.12] }, LowerLegR: { r: [0.9, 0, 0] } })],
  [0.38, G({ Hips: { p: [0, -0.2, 0.12] }, Spine: { r: [0.75, 0, 0] }, Chest: { r: [0.3, 0, 0] }, Head: { r: [0.3, 0, 0] }, UpperArmL: { r: [-0.4, 0, 0.15] }, LowerArmL: { r: [-0.2, 0, 0] }, UpperArmR: { r: [-0.4, 0, -0.15] }, LowerArmR: { r: [-0.2, 0, 0] } }), 'out'],
  [0.5, G({ Hips: { p: [0, -0.2, 0.12] }, Spine: { r: [0.65, 0, 0] }, UpperArmL: { r: [-0.6, 0, 0.2] }, UpperArmR: { r: [-0.6, 0, -0.2] } }), 'io'],
  [0.7, GUARD, 'io']]));
clip('grabbed', 0.8, true, (t) => {
  const s = S((t / 0.8) * PI * 2), c = C((t / 0.8) * PI * 4);
  return merge(REST, { Hips: { p: [0, -0.1, 0], r: [-0.12, 0, 0] }, Spine: { r: [0.1, s * 0.1, 0] }, Chest: { r: [0.02, -s * 0.12, 0] }, Head: { r: [-0.05 + c * 0.1, s * 0.25, 0] }, // held off at arm's length, head back: clear of the holder's
   
    UpperArmL: { r: [-0.15 + s * 0.3, 0, 0.75] }, UpperArmR: { r: [-0.15 - s * 0.3, 0, -0.75] }, LowerArmL: { r: [-0.9, 0, 0] }, LowerArmR: { r: [-0.9, 0, 0] }, // flailing out at the sides, clear of the arms that hold him
    UpperLegL: { r: [-0.4 + s * 0.35, 0, 0.1] }, UpperLegR: { r: [-0.4 - s * 0.35, 0, -0.1] }, LowerLegL: { r: [0.7, 0, 0] }, LowerLegR: { r: [0.7, 0, 0] } });
});
clip('thrown', 0.7, true, (t) => {
  const s = S((t / 0.7) * PI * 2);
  return merge(REST, { Hips: { r: [-0.9, 0, s * 0.1] }, Spine: { r: [-0.3, 0, 0] }, Head: { r: [-0.4, 0, 0] }, UpperArmL: { r: [-2.4, 0, 0.6 + s * 0.3] }, UpperArmR: { r: [-2.4, 0, -0.6 - s * 0.3] }, LowerArmL: { r: [-0.4, 0, 0] }, LowerArmR: { r: [-0.4, 0, 0] },
    UpperLegL: { r: [-0.7 + s * 0.3, 0, 0.25] }, UpperLegR: { r: [-0.3 - s * 0.3, 0, -0.25] }, LowerLegL: { r: [1.0, 0, 0] }, LowerLegR: { r: [0.7, 0, 0] } });
});

// hurt: a head snap, a body blow that folds the target, a big stagger; each recoils, overshoots and settles
clip('hit', 0.32, false, keyed([
  [0, GUARD],
  [0.05, G({ Hips: { p: [0, -0.08, -0.08], r: [0, 0.1, 0] }, Spine: { r: [-0.25, 0, 0] }, Chest: { r: [-0.25, -0.2, 0] }, Neck: { r: [-0.25, 0, 0] }, Head: { r: [-0.55, 0.35, 0.15] }, UpperArmL: { r: [-0.3, 0, 0.6] }, UpperArmR: { r: [-0.3, 0, -0.6] }, LowerArmL: { r: [-0.9, 0, 0] }, LowerArmR: { r: [-0.9, 0, 0] } }), 'out'],
  [0.17, G({ Spine: { r: [0.2, 0, 0] }, Head: { r: [0.15, 0.1, 0] } }), 'io'],
  [0.32, GUARD, 'io']]));
clip('hit_gut', 0.36, false, keyed([
  [0, GUARD],
  [0.06, G({ Hips: { p: [0, -0.14, -0.1], r: [0, 0, 0] }, Spine: { r: [0.65, 0, 0] }, Chest: { r: [0.35, 0, 0] }, Head: { r: [-0.35, 0, 0] }, UpperArmL: { r: [-0.6, 0, 0.1] }, UpperArmR: { r: [-0.6, 0, -0.1] }, LowerArmL: { r: [-1.9, 0, 0] }, LowerArmR: { r: [-1.9, 0, 0] }, UpperLegL: { r: [-0.5, 0, 0.1] }, LowerLegL: { r: [0.8, 0, 0] }, UpperLegR: { r: [-0.1, 0, -0.1] }, LowerLegR: { r: [0.7, 0, 0] } }), 'out'],
  [0.2, G({ Spine: { r: [0.4, 0, 0] }, Chest: { r: [0.2, 0, 0] }, Head: { r: [-0.1, 0, 0] } }), 'io'],
  [0.36, GUARD, 'io']]));
clip('hit_hard', 0.42, false, keyed([
  [0, GUARD],
  [0.07, G({ Hips: { p: [0, -0.1, -0.18], r: [-0.25, 0.3, 0] }, Spine: { r: [-0.4, 0.35, 0] }, Chest: { r: [-0.3, 0.35, 0] }, Head: { r: [-0.65, 0.5, 0.2] }, UpperArmL: { r: [-0.2, 0, 1.1] }, UpperArmR: { r: [-0.5, 0, -0.8] }, LowerArmL: { r: [-0.4, 0, 0] }, LowerArmR: { r: [-0.6, 0, 0] }, UpperLegL: { r: [0.3, 0, 0.15] }, LowerLegL: { r: [0.3, 0, 0] } }), 'out'],
  [0.22, G({ Hips: { p: [0, -0.12, -0.05] }, Spine: { r: [0.3, -0.1, 0] }, Head: { r: [0.2, -0.1, 0] } }), 'io'],
  [0.42, GUARD, 'io']]));
const LYING = merge(REST, {
  Hips: { p: [0, -0.82, 0], r: [-1.5708, 0, 0] }, Head: { r: [0.2, 0.3, 0] }, Spine: { r: [-0.05, 0, 0] },
  UpperArmL: { r: [-0.4, 0, 0.7] }, UpperArmR: { r: [-0.3, 0, -0.8] }, LowerArmL: { r: [-0.6, 0, 0] }, LowerArmR: { r: [-0.4, 0, 0] },
  UpperLegL: { r: [0.05, 0, 0.2] }, UpperLegR: { r: [-0.4, 0, -0.25] }, LowerLegL: { r: [0.15, 0, 0] }, LowerLegR: { r: [0.9, 0, 0] }, FootL: { r: [0.4, 0, 0] }, FootR: { r: [0.2, 0, 0] },
});
clip('knockdown', 0.85, false, keyed([
  [0, GUARD],
  [0.12, merge(GUARD, { Hips: { p: [0, 0.05, -0.2], r: [-0.55, 0, 0] }, Spine: { r: [-0.35, 0, 0] }, Head: { r: [-0.6, 0, 0] }, UpperArmL: { r: [-1.6, 0, 0.6] }, UpperArmR: { r: [-1.6, 0, -0.6] }, LowerArmL: { r: [-0.3, 0, 0] }, LowerArmR: { r: [-0.3, 0, 0] }, UpperLegL: { r: [-0.6, 0, 0.2] }, LowerLegL: { r: [0.8, 0, 0] }, UpperLegR: { r: [-0.2, 0, -0.2] } }), 'out'],
  [0.42, merge(LYING, { Hips: { p: [0, -0.74, -0.5], r: [-1.85, 0, 0] }, UpperLegL: { r: [-0.9, 0, 0.2] }, UpperLegR: { r: [-0.7, 0, -0.2] }, UpperArmL: { r: [-0.9, 0, 0.9] }, UpperArmR: { r: [-0.9, 0, -0.9] } }), 'in'],
  [0.54, merge(LYING, { Hips: { p: [0, -0.66, -0.55], r: [-1.35, 0, 0] }, Head: { r: [0.5, 0.2, 0] }, UpperLegL: { r: [-0.5, 0, 0.2] }, UpperLegR: { r: [-0.6, 0, -0.2] } }), 'out'],
  [0.66, merge(LYING, { Hips: { p: [0, -0.8, -0.58], r: [-1.6, 0, 0] } }), 'in'],
  [0.85, LYING, 'io']]));
clip('down', 1.5, true, (t) => { const b = S((t / 1.5) * PI * 2); return merge(LYING, { Chest: { r: [b * 0.04, 0, 0] }, Head: { r: [0.2 + b * 0.05, 0.3, 0] }, LowerLegR: { r: [0.9 + b * 0.05, 0, 0] } }); });
clip('getup', 0.9, false, keyed([
  [0, LYING],
  [0.22, merge(LYING, { Hips: { p: [0, -0.72, -0.05], r: [-1.2, 0.6, 0.3] }, Spine: { r: [0.3, 0.3, 0] }, UpperArmR: { r: [-0.2, 0, -0.3] }, UpperLegR: { r: [-1.4, 0, -0.1] }, LowerLegR: { r: [2.0, 0, 0] } })],
  [0.45, merge(REST, { Hips: { p: [0, -0.5, -0.08], r: [-0.6, 0.2, 0] }, Spine: { r: [0.6, 0, 0] }, Head: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-0.9, 0, 0.3] }, UpperArmR: { r: [-0.5, 0, -0.3] }, LowerArmR: { r: [-0.3, 0, 0] }, UpperLegL: { r: [-1.7, 0, 0.2] }, LowerLegL: { r: [2.1, 0, 0] }, UpperLegR: { r: [0.1, 0, -0.1] }, LowerLegR: { r: [1.9, 0, 0] } }), 'io'],
  [0.7, G({ Hips: { p: [0, -0.16, 0] }, Spine: { r: [0.35, 0, 0] }, Head: { r: [-0.2, 0, 0] } }), 'io'],
  [0.9, GUARD, 'io']]));
clip('dead', 1, true, () => merge(LYING, { Head: { r: [0.3, 0.6, 0] } }));
// face down on the street (a ragdoll that settled on its front gets up with this one): push up, a knee under, stand
const PRONE = merge(REST, {
  Hips: { p: [0, -0.84, 0], r: [1.5708, 0, 0] }, Spine: { r: [0.05, 0, 0] }, Head: { r: [-0.45, 0.35, 0] },
  UpperArmL: { r: [-0.9, 0, 0.75] }, LowerArmL: { r: [-1.5, 0, 0] }, UpperArmR: { r: [-0.9, 0, -0.75] }, LowerArmR: { r: [-1.5, 0, 0] },
  UpperLegL: { r: [0.05, 0, 0.12] }, UpperLegR: { r: [0.0, 0, -0.15] }, LowerLegL: { r: [0.2, 0, 0] }, LowerLegR: { r: [0.35, 0, 0] }, FootL: { r: [0.5, 0, 0] }, FootR: { r: [0.5, 0, 0] },
});
clip('getup_prone', 0.9, false, keyed([
  [0, PRONE],
  [0.24, merge(PRONE, { Hips: { p: [0, -0.68, 0.04], r: [1.15, 0, 0] }, Spine: { r: [-0.35, 0, 0] }, Head: { r: [-0.5, 0, 0] }, UpperArmL: { r: [-1.25, 0, 0.25] }, LowerArmL: { r: [-0.15, 0, 0] }, UpperArmR: { r: [-1.25, 0, -0.25] }, LowerArmR: { r: [-0.15, 0, 0] } }), 'io'],
  [0.46, merge(REST, { Hips: { p: [0, -0.48, -0.06], r: [0.45, 0, 0] }, Spine: { r: [0.45, 0, 0] }, Head: { r: [-0.35, 0, 0] }, UpperArmL: { r: [-0.6, 0, 0.3] }, LowerArmL: { r: [-0.4, 0, 0] }, UpperArmR: { r: [-0.7, 0, -0.3] }, LowerArmR: { r: [-0.3, 0, 0] },
    UpperLegL: { r: [-1.6, 0, 0.15] }, LowerLegL: { r: [1.95, 0, 0] }, UpperLegR: { r: [-0.15, 0, -0.1] }, LowerLegR: { r: [1.95, 0, 0] }, FootR: { r: [0.6, 0, 0] } }), 'io'],
  [0.7, G({ Hips: { p: [0, -0.16, 0] }, Spine: { r: [0.35, 0, 0] }, Head: { r: [-0.2, 0, 0] } }), 'io'],
  [0.9, GUARD, 'io']]));

// weapons, pick-up, taunt, boss moves, block
const SWING_DOWN = G({ Hips: { p: [0, -0.2, 0.12] }, Spine: { r: [0.6, 0.2, 0] }, Chest: { r: [0.35, 0.25, 0] }, Head: { r: [-0.2, -0.1, 0] },
  UpperArmR: { r: [-1.1, 0, -0.1] }, LowerArmR: { r: [-0.1, 0, 0] }, UpperArmL: { r: [-1.0, 0, 0.15] }, LowerArmL: { r: [-0.2, 0, 0] },
  UpperLegL: { r: [-0.8, 0, 0.12] }, LowerLegL: { r: [0.9, 0, 0] }, UpperLegR: { r: [0.45, 0, -0.1] }, LowerLegR: { r: [0.3, 0, 0] } });
clip('swing', 0.62, false, keyed([
  [0, GUARD],
  [0.18, G({ Hips: { p: [0, -0.06, -0.06] }, Spine: { r: [-0.3, -0.35, 0] }, Chest: { r: [-0.25, -0.35, 0] }, Head: { r: [-0.15, 0.2, 0] }, UpperArmR: { r: [-3.0, 0, -0.15] }, LowerArmR: { r: [-0.9, 0, 0] }, UpperArmL: { r: [-2.7, 0, 0.15] }, LowerArmL: { r: [-1.1, 0, 0] } })],
  [0.27, SWING_DOWN, 'out'],
  [0.33, merge(SWING_DOWN, { Spine: { r: [0.72, 0.25, 0] }, UpperArmR: { r: [-0.8, 0, -0.1] }, UpperArmL: { r: [-0.7, 0, 0.15] } }), 'io'],
  [0.44, SWING_DOWN, 'io'],
  [0.62, GUARD, 'io']]));
const STAB_EXT = G({ Hips: { p: [0, -0.12, 0.16], r: [0, -0.3, 0] }, Spine: { r: [0.2, 0.4, 0] }, Chest: { r: [0.1, 0.35, 0] }, UpperArmR: { r: [-1.55, 0, -0.05] }, LowerArmR: { r: [-0.05, 0, 0] }, UpperLegL: { r: [-0.85, 0, 0.12] }, LowerLegL: { r: [0.85, 0, 0] }, UpperLegR: { r: [0.5, 0, -0.1] }, LowerLegR: { r: [0.2, 0, 0] } });
clip('stab', 0.5, false, keyed([
  [0, GUARD], [0.12, G({ Spine: { r: [0.08, -0.35, 0] }, Chest: { r: [0.04, -0.3, 0] }, UpperArmR: { r: [-0.4, 0.3, -0.3] }, LowerArmR: { r: [-2.3, 0, 0] }, Hips: { p: [0, -0.12, -0.06] } })],
  [0.2, STAB_EXT, 'out'], [0.34, merge(STAB_EXT, { Chest: { r: [0.15, 0.45, 0] } }), 'io'], [0.5, GUARD, 'io']]));
clip('pickup', 0.5, false, keyed([
  [0, GUARD], [0.22, G({ Hips: { p: [0, -0.42, 0.05] }, Spine: { r: [0.75, 0, 0] }, UpperArmR: { r: [-0.5, 0, -0.1] }, LowerArmR: { r: [-0.3, 0, 0] }, UpperLegL: { r: [-1.1, 0, 0.12] }, LowerLegL: { r: [1.7, 0, 0] }, UpperLegR: { r: [-0.6, 0, -0.1] }, LowerLegR: { r: [1.5, 0, 0] } }), 'io'],
  [0.5, GUARD, 'io']]));
const BECKON_A = G({ Hips: { p: [0, -0.04, 0] }, Chest: { r: [-0.2, 0, 0] }, Head: { r: [-0.25, 0, 0] }, UpperArmR: { r: [-1.4, 0.3, -0.1] }, LowerArmR: { r: [-0.5, 0, 0] }, HandR: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-0.1, 0, 0.35] }, LowerArmL: { r: [-0.3, 0, 0] } });
const BECKON_B = merge(BECKON_A, { LowerArmR: { r: [-1.9, 0, 0] }, HandR: { r: [0.6, 0, 0] } });
clip('taunt', 1.4, false, keyed([
  [0, GUARD],
  [0.25, G({ Chest: { r: [-0.3, 0, 0] }, Head: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-0.3, 0, 1.25] }, UpperArmR: { r: [-0.3, 0, -1.25] }, LowerArmL: { r: [-0.6, 0, 0] }, LowerArmR: { r: [-0.6, 0, 0] } }), 'back'],
  [0.5, G({ Chest: { r: [-0.3, 0, 0] }, Head: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-0.3, 0, 1.25] }, UpperArmR: { r: [-0.3, 0, -1.25] }, LowerArmL: { r: [-0.6, 0, 0] }, LowerArmR: { r: [-0.6, 0, 0] } })],
  [0.66, BECKON_A, 'io'], [0.8, BECKON_B, 'io'], [0.94, BECKON_A, 'io'], [1.08, BECKON_B, 'io'],
  [1.4, GUARD, 'io']]));
const SLAM_DOWN = G({ Hips: { p: [0, -0.34, 0.2] }, Spine: { r: [0.95, 0, 0] }, Chest: { r: [0.4, 0, 0] }, Head: { r: [-0.4, 0, 0] }, UpperArmL: { r: [-0.5, 0, 0.3] }, UpperArmR: { r: [-0.5, 0, -0.3] }, LowerArmL: { r: [-0.2, 0, 0] }, LowerArmR: { r: [-0.2, 0, 0] },
  UpperLegL: { r: [-1.0, 0, 0.2] }, LowerLegL: { r: [1.2, 0, 0] }, UpperLegR: { r: [0.1, 0, -0.2] }, LowerLegR: { r: [0.9, 0, 0] } });
clip('slam', 1.1, false, keyed([
  [0, GUARD],
  [0.5, G({ Hips: { p: [0, -0.02, -0.12] }, Spine: { r: [-0.55, 0, 0] }, Chest: { r: [-0.35, 0, 0] }, Head: { r: [-0.3, 0, 0] }, UpperArmL: { r: [-3.05, 0, 0.3] }, UpperArmR: { r: [-3.05, 0, -0.3] }, LowerArmL: { r: [-0.4, 0, 0] }, LowerArmR: { r: [-0.4, 0, 0] }, FootL: { r: [0.4, 0, 0] }, FootR: { r: [0.4, 0, 0] } }), 'io'],
  [0.64, SLAM_DOWN, 'in'],
  [0.72, merge(SLAM_DOWN, { Hips: { p: [0, -0.38, 0.2] }, Spine: { r: [1.05, 0, 0] } }), 'out'],
  [0.92, SLAM_DOWN, 'io'],
  [1.1, GUARD, 'io']]));
// spin: the whole body turns once, arms out
const SPIN_ARMS = { UpperArmL: { r: [-0.15, 0, 1.45] }, UpperArmR: { r: [-0.15, 0, -1.45] }, LowerArmL: { r: [-0.15, 0, 0] }, LowerArmR: { r: [-0.15, 0, 0] }, Spine: { r: [0.05, 0, 0] } };
clip('spin', 0.7, false, (t) => {
  if (t < 0.12) return lerpPose(GUARD, G({ ...SPIN_ARMS, Hips: { p: [0, -0.12, 0], r: [0, -0.4, 0] } }), EASE.io(t / 0.12));
  if (t < 0.52) { const u = (t - 0.12) / 0.4; return G({ ...SPIN_ARMS, Hips: { p: [0, -0.12 + 0.05 * S(u * PI), 0], r: [0, -0.4 + EASE.out(u) * (PI * 2 + 0.4), 0] }, Head: { r: [0, -0.3, 0] } }); }
  return lerpPose(G({ ...SPIN_ARMS, Hips: { p: [0, -0.12, 0], r: [0, PI * 2, 0] } }), merge(GUARD, { Hips: { p: [0, -0.07, 0], r: [0, PI * 2 + 0.18, 0] } }), EASE.io((t - 0.52) / 0.18));
});
// Dolly's own moves (the windows are the shared attacks': hammer = finisher, headbutt = kick, lariat = spin)
clip('hammer', 42/60, false, () => GUARD, ['dolly']);
clip('headbutt', 33/60, false, () => GUARD, ['dolly']);
clip('lariat', 42/60, false, () => GUARD, ['dolly']);
clip('block', 0.5, true, (t) => { const b = S((t / 0.5) * PI * 2); return G({ Hips: { p: [0, -0.14, 0] }, Spine: { r: [0.2, 0, 0] }, UpperArmL: { r: [-1.15 + b * 0.04, 0.35, 0.05] }, LowerArmL: { r: [-2.35, 0, 0] }, UpperArmR: { r: [-1.15 - b * 0.04, -0.35, -0.05] }, LowerArmR: { r: [-2.35, 0, 0] }, Head: { r: [0.25, 0, 0] } }); });

// a 1950s tough: fists up high by the chin, a bounce on the toes, the comb run back through the pompadour (a taunt), a
// lowered-shoulder charge, a jacket flick (both hands snap the leather open, then a backhand)
const BOXER = G({ Hips: { p: [0, -0.09, 0], r: [0, 0.3, 0] }, Spine: { r: [0.16, -0.12, 0] }, Chest: { r: [0.08, -0.16, 0] }, Head: { r: [0.1, 0.12, 0] },
  UpperArmL: { r: [-0.95, -0.3, 0.22] }, LowerArmL: { r: [-2.35, 0, 0] }, UpperArmR: { r: [-1.0, 0.25, -0.18] }, LowerArmR: { r: [-2.4, 0, 0] } });
clip('idle_boxer', 0.9, true, (t) => {
  const w = (t / 0.9) * PI * 2, b = Math.abs(S(w)), s2 = S(w);
  return merge(BOXER, { Hips: { p: [s2 * 0.012, -0.09 + b * 0.025, 0], r: [0, 0.3, 0] }, Chest: { r: [0.08 + b * 0.03, -0.16 + s2 * 0.05, 0] },
    UpperArmL: { r: [-0.95 - b * 0.06, -0.3, 0.22] }, UpperArmR: { r: [-1.0 + s2 * 0.08, 0.25, -0.18] }, Head: { r: [0.1, 0.12 + s2 * 0.04, 0] },
    LowerLegL: { r: [0.5 - b * 0.2, 0, 0] }, LowerLegR: { r: [0.45 - b * 0.2, 0, 0] }, FootL: { r: [-0.1 + b * 0.2, 0.1, 0] }, FootR: { r: [-0.25 + b * 0.2, 0.2, 0] } });
});
const COMB_HIP = { UpperArmL: { r: [0.15, 0, 0.55] }, LowerArmL: { r: [-1.5, 0, 0] }, HandL: { r: [0, 0, -0.3] } };
const COMB_A = merge(REST, COMB_HIP, { Hips: { p: [0, -0.02, 0], r: [0, -0.15, 0.04] }, Spine: { r: [-0.04, 0, 0] }, Head: { r: [-0.12, -0.25, 0.12] },
  UpperArmR: { r: [-2.4, 0.3, 0.75] }, LowerArmR: { r: [-1.6, 0, 0] }, HandR: { r: [-0.4, 0, 0.3] } });
const COMB_B = merge(COMB_A, { Head: { r: [0.08, -0.25, 0.12] }, UpperArmR: { r: [-2.85, 0.2, 0.55] }, LowerArmR: { r: [-1.15, 0, 0] }, HandR: { r: [0.2, 0, 0.3] } });
clip('comb', 1.6, false, keyed([
  [0, BOXER], [0.25, COMB_A, 'io'], [0.55, COMB_B, 'io'], [0.7, COMB_A, 'io'], [1.0, COMB_B, 'io'],
  [1.2, merge(COMB_B, { UpperArmR: { r: [-2.2, 0.2, -0.9] }, LowerArmR: { r: [-0.9, 0, 0] }, Head: { r: [-0.1, -0.1, 0] } }), 'io'], [1.6, BOXER, 'io']]));
clip('shoulder', 0.5, true, (t) => {
  const p = walkPose(t, 0.5, true);
  return merge(p, { Hips: { p: [0, -0.12, 0], r: [0.1, -0.7, 0] }, Spine: { r: [0.45, -0.35, 0.1] }, Chest: { r: [0.15, -0.3, 0.15] }, Head: { r: [-0.35, 0.6, 0] },
    UpperArmL: { r: [-0.4, 0, 0.15] }, LowerArmL: { r: [-1.9, 0, 0] }, UpperArmR: { r: [-0.6, 0.2, -0.3] }, LowerArmR: { r: [-2.2, 0, 0] } });
});
const LAPELS = G({ Spine: { r: [0.1, 0, 0] }, Chest: { r: [0.15, 0, 0] }, Head: { r: [0.15, 0, 0] }, UpperArmL: { r: [-0.6, 0.6, -0.35] }, LowerArmL: { r: [-2.3, 0, 0] }, UpperArmR: { r: [-0.6, -0.6, 0.35] }, LowerArmR: { r: [-2.3, 0, 0] } });
const FLICK_OUT = G({ Hips: { p: [0, -0.06, 0.06] }, Spine: { r: [-0.15, 0, 0] }, Chest: { r: [-0.25, 0, 0] }, Head: { r: [-0.25, 0, 0] }, UpperArmL: { r: [-0.2, 0.1, 0.95] }, LowerArmL: { r: [-0.5, 0, 0] }, UpperArmR: { r: [-0.2, -0.1, -0.95] }, LowerArmR: { r: [-0.5, 0, 0] } });
const BACKHAND = G({ Hips: { p: [0, -0.1, 0.14], r: [0, -0.5, 0] }, Spine: { r: [0.12, 0.45, 0] }, Chest: { r: [0.08, 0.6, 0] }, Head: { r: [0, -0.4, 0] },
  UpperArmR: { r: [-1.45, -0.5, -0.4] }, LowerArmR: { r: [-0.25, 0, 0] }, UpperArmL: { r: [-0.7, -0.15, 0.25] }, LowerArmL: { r: [-2.3, 0, 0] } });
clip('flick', 0.6, false, keyed([
  [0, GUARD], [0.1, LAPELS, 'io'], [0.2, FLICK_OUT, 'out'], [0.3, merge(FLICK_OUT, { Chest: { r: [-0.3, -0.3, 0] }, UpperArmR: { r: [-0.9, 0.6, -0.5] }, LowerArmR: { r: [-1.6, 0, 0] } }), 'io'],
  [0.38, BACKHAND, 'out'], [0.46, BACKHAND, 'io'], [0.6, GUARD, 'io']]));

// the thumbs-up taunt: weight dropped onto one hip, a lean back, chin up and cocked, the right arm out front with the
// thumb up (a fist, the thumb raised), the left hand on the hip; the thumb pumps twice on the beat
const THUMB = merge(REST, {
  Hips: { p: [0.035, -0.025, 0], r: [0, -0.3, 0.08] }, Spine: { r: [-0.07, 0.12, -0.1] }, Chest: { r: [-0.1, 0.16, -0.05] },
  Neck: { r: [-0.04, 0.05, 0] }, Head: { r: [-0.14, 0.22, 0.16] },
  UpperArmR: { r: [-1.25, -0.2, -0.12] }, LowerArmR: { r: [-0.6, 0, 0] }, HandR: { r: [0.1, 0, 0] },
  UpperArmL: { r: [0.15, 0, 0.55] }, LowerArmL: { r: [-1.5, 0, 0] }, HandL: { r: [0, 0, -0.3] },
  UpperLegL: { r: [-0.04, 0.08, 0.1] }, LowerLegL: { r: [0.04, 0, 0] },
  UpperLegR: { r: [-0.16, -0.28, -0.12] }, LowerLegR: { r: [0.36, 0, 0] }, FootR: { r: [0.12, -0.25, 0] },
});
const THUMB_PUMP = merge(THUMB, { UpperArmR: { r: [-1.38, -0.2, -0.12] }, LowerArmR: { r: [-0.5, 0, 0] }, Head: { r: [-0.06, 0.22, 0.12] }, Hips: { p: [0.035, -0.04, 0], r: [0, -0.3, 0.08] } });
clip('thumbsup', 1.5, false, keyed([
  [0, BOXER], [0.24, THUMB, 'back'], [0.42, THUMB_PUMP, 'out'], [0.56, THUMB, 'io'], [0.7, THUMB_PUMP, 'out'], [0.84, THUMB, 'io'],
  [1.15, THUMB, 'io'], [1.5, BOXER, 'io']]));
// the jukebox thump: the right fist goes up behind his head while he looks at the fighters (the wind-up is the tell),
// then a hammer fist down onto the jukebox in front of him at 0.6 s, a bounce off it, back to the guard
const THUMP_UP = G({ Hips: { p: [0, -0.04, -0.04], r: [0, 0.3, 0] }, Spine: { r: [-0.12, 0.18, 0.06] }, Chest: { r: [-0.16, 0.3, 0.1] }, Head: { r: [-0.05, 0.55, 0] },
  UpperArmR: { r: [-2.75, 0.1, -0.35] }, LowerArmR: { r: [-1.35, 0, 0] }, HandR: { r: [0.3, 0, 0] }, UpperArmL: { r: [-0.5, -0.1, 0.35] }, LowerArmL: { r: [-1.9, 0, 0] } });
const THUMP_HIT = G({ Hips: { p: [0, -0.13, 0.06], r: [0, -0.1, 0] }, Spine: { r: [0.3, -0.05, 0.05] }, Chest: { r: [0.22, -0.1, 0.08] }, Head: { r: [0.15, -0.05, 0] },
  UpperArmR: { r: [-1.1, 0.15, -0.3] }, LowerArmR: { r: [-0.35, 0, 0] }, HandR: { r: [0.35, 0, 0] }, UpperArmL: { r: [-0.4, -0.1, 0.4] }, LowerArmL: { r: [-1.6, 0, 0] },
  UpperLegL: { r: [-0.6, -0.1, 0.12] }, LowerLegL: { r: [0.75, 0, 0] } });
clip('thump', 1.0, false, keyed([
  [0, BOXER], [0.3, THUMP_UP, 'io'], [0.5, merge(THUMP_UP, { UpperArmR: { r: [-2.85, 0.1, -0.35] }, Head: { r: [-0.05, 0.6, 0] } }), 'io'],
  [0.6, THUMP_HIT, 'in'], [0.68, merge(THUMP_HIT, { UpperArmR: { r: [-1.25, 0.15, -0.3] }, Spine: { r: [0.26, -0.05, 0.05] } }), 'out'], [0.76, THUMP_HIT, 'io'], [1.0, BOXER, 'io']]));

// ── pose to rotation tracks ─────────────────────────────────────────────
// the heckler's haymaker: a big looping right, wound up from the hip with the whole body turned away (the tell), thrown
// round in an arc, then the follow-through carries him off balance and he has to catch himself (an opening)
const HAY_BACK = G({ Hips: { p: [0, -0.1, -0.06], r: [0, 0.45, 0] }, Spine: { r: [0.05, -0.4, 0] }, Chest: { r: [-0.08, -0.6, 0] }, Head: { r: [-0.05, 0.4, 0] },
  UpperArmR: { r: [0.15, 0.35, -1.25] }, LowerArmR: { r: [-1.35, 0, 0] }, HandR: { r: [0.2, 0, 0] }, UpperArmL: { r: [-0.95, -0.2, 0.35] }, LowerArmL: { r: [-1.5, 0, 0] },
  UpperLegL: { r: [-0.35, -0.1, 0.12] }, LowerLegL: { r: [0.3, 0, 0] }, UpperLegR: { r: [0.15, -0.25, -0.15] }, LowerLegR: { r: [0.65, 0, 0] } });
const HAY_HIT = G({ Hips: { p: [0, -0.12, 0.14], r: [0, -0.45, 0] }, Spine: { r: [0.25, 0.5, 0] }, Chest: { r: [0.15, 0.78, 0] }, Head: { r: [0.05, -0.45, 0] },
  UpperArmR: { r: [-1.5, -0.3, -0.6] }, LowerArmR: { r: [-0.55, 0, 0] }, UpperArmL: { r: [-0.3, 0, 0.65] }, LowerArmL: { r: [-1.0, 0, 0] },
  UpperLegL: { r: [-0.75, -0.1, 0.12] }, LowerLegL: { r: [0.7, 0, 0] }, UpperLegR: { r: [0.45, -0.25, -0.12] }, LowerLegR: { r: [0.25, 0, 0] }, FootR: { r: [0.4, 0.3, 0] } });
// (the heckler's: B-PT18 a wild flail, not a strong man's punch: the arm nearly straight, the other arm windmilling for balance,
// and the follow-through spins him round off balance)
const HAY_OVER = merge(HAY_HIT, { Hips: { p: [0, -0.18, 0.22], r: [0.1, -0.95, 0.12] }, Spine: { r: [0.55, 0.8, 0.1] }, Chest: { r: [0.42, 1.2, 0.08] }, Head: { r: [0.35, -0.7, 0.2] },
  UpperArmR: { r: [-0.9, -0.95, 0.35] }, LowerArmR: { r: [-0.25, 0, 0] }, UpperArmL: { r: [-1.6, 0, 1.4] }, LowerArmL: { r: [-0.3, 0, 0] } });
clip('haymaker', 1.15, false, keyed([
  [0, GUARD],
  [0.43, HAY_BACK, 'io'],
  [0.5, HAY_HIT, 'out'],
  [0.6, HAY_OVER, 'io'],
  [0.85, merge(HAY_OVER, { UpperArmL: { r: [-2.4, 0, 1.0] }, UpperArmR: { r: [0.3, 0, -1.2] }, Head: { r: [0.15, -0.4, 0.25] }, Hips: { p: [0.05, -0.14, 0.18], r: [0.05, -1.2, 0.15] } }), 'io'],
  [1.15, GUARD, 'io']]), ['heckler']);
// the creep: a hunched lurching walk (one leg dragged), and the flash: he spreads his coat wide with both hands and lunges
clip('lurch', 1.3, true, (t) => {
  const p = walkPose(t, 1.3, false), w = (t / 1.3) * PI * 2;
  return merge(p, { Spine: { r: [0.32, -S(w) * 0.12, S(w) * 0.06] }, Chest: { r: [0.18, -S(w) * 0.1, 0] }, Neck: { r: [-0.15, 0, 0] }, Head: { r: [-0.25, S(w * 0.5) * 0.25, S(w) * 0.1] },
    Hips: { p: [S(w) * 0.03, -0.04 - Math.abs(S(w)) * 0.03, 0], r: [0, S(w) * 0.08, S(w) * 0.08] }, UpperLegR: { r: [p.UpperLegR.r[0] * 0.45 + 0.1, 0, -0.08] }, LowerLegR: { r: [0.15, 0, 0] }, FootR: { r: [0.25, 0, 0] },
    UpperArmL: { r: [-0.35, 0, 0.12] }, LowerArmL: { r: [-1.1, 0, 0] }, UpperArmR: { r: [-0.3 - S(w) * 0.2, 0, -0.1] }, LowerArmR: { r: [-0.9, 0, 0] } });
}, ['creep']);
const FLASH_OPEN = merge(REST, { Hips: { p: [0, -0.06, 0.12] }, Spine: { r: [-0.18, 0, 0] }, Chest: { r: [-0.22, 0, 0] }, Head: { r: [-0.2, 0, 0] },
  UpperArmL: { r: [-0.5, 0, 1.35] }, LowerArmL: { r: [-0.5, 0, 0] }, UpperArmR: { r: [-0.5, 0, -1.35] }, LowerArmR: { r: [-0.5, 0, 0] },
  UpperLegL: { r: [-0.6, 0, 0.1] }, LowerLegL: { r: [0.6, 0, 0] }, UpperLegR: { r: [0.35, 0, -0.1] }, LowerLegR: { r: [0.2, 0, 0] } });
clip('flash', 1.1, false, keyed([
  [0, merge(REST, { Spine: { r: [0.3, 0, 0] }, UpperArmL: { r: [-0.9, 0.3, 0.1] }, LowerArmL: { r: [-1.9, 0, 0] }, UpperArmR: { r: [-0.9, -0.3, -0.1] }, LowerArmR: { r: [-1.9, 0, 0] } })],
  [0.42, merge(REST, { Hips: { p: [0, -0.1, -0.06] }, Spine: { r: [0.45, 0, 0] }, Head: { r: [0.1, 0, 0] }, UpperArmL: { r: [-0.6, 0.4, 0.05] }, LowerArmL: { r: [-2.2, 0, 0] }, UpperArmR: { r: [-0.6, -0.4, -0.05] }, LowerArmR: { r: [-2.2, 0, 0] }, UpperLegL: { r: [-0.3, 0, 0.1] }, LowerLegL: { r: [0.6, 0, 0] }, UpperLegR: { r: [-0.1, 0, -0.1] }, LowerLegR: { r: [0.5, 0, 0] } }), 'io'],
  [0.52, FLASH_OPEN, 'out'],
  [0.8, merge(FLASH_OPEN, { Spine: { r: [-0.25, 0, 0] }, Head: { r: [-0.3, 0.2, 0] } }), 'io'],
  [1.1, REST, 'io']]), ['creep']);
// hit reactions that sell the face from the street camera (B-PT13): the big men recoil, the small ones rage, the creep
// swoons. Each snaps in, holds and settles back to the guard; the game plays them instead of the plain flinch.
const RECOIL = merge(REST, { Hips: { p: [0, -0.1, -0.12], r: [0.12, 0, 0] }, Spine: { r: [-0.28, 0, 0] }, Chest: { r: [-0.22, 0, 0] }, Neck: { r: [0.25, 0, 0] }, Head: { r: [-0.1, 0, 0] },
  UpperArmL: { r: [-0.4, -0.9, 1.25] }, LowerArmL: { r: [-1.6, 0, 0] }, HandL: { r: [-0.6, 0, 0] }, UpperArmR: { r: [-0.4, 0.9, -1.25] }, LowerArmR: { r: [-1.6, 0, 0] }, HandR: { r: [-0.6, 0, 0] },
  UpperLegL: { r: [-0.35, 0, 0.12] }, LowerLegL: { r: [0.7, 0, 0] }, UpperLegR: { r: [-0.1, 0, -0.14] }, LowerLegR: { r: [0.5, 0, 0] }, FootL: { r: [-0.3, 0, 0] } });
clip('react_fear', 0.75, false, (t) => {
  const u = t / 0.75, k = ss(0, 0.12, u) * (1 - ss(0.72, 1, u)), sh = Math.sin(t * 70) * 0.04 * k; // a quick cower and a tremble
  return lerpPose(GUARD, merge(RECOIL, { Chest: { r: [-0.22, sh * 2, 0] }, Head: { r: [-0.1, sh * 3, 0] }, Hips: { p: [sh * 0.2, -0.1, -0.12] } }), k);
});
const RAGE = G({ Hips: { p: [0, -0.12, 0.1] }, Spine: { r: [0.38, 0, 0] }, Chest: { r: [0.2, 0, 0] }, Neck: { r: [-0.15, 0, 0] }, Head: { r: [-0.25, 0, 0] },
  UpperArmL: { r: [0.35, 0, 0.55] }, LowerArmL: { r: [-1.25, 0, 0] }, UpperArmR: { r: [0.35, 0, -0.55] }, LowerArmR: { r: [-1.25, 0, 0] },
  UpperLegL: { r: [-0.55, 0, 0.12] }, LowerLegL: { r: [0.8, 0, 0] }, UpperLegR: { r: [0.3, 0, -0.12] }, LowerLegR: { r: [0.5, 0, 0] } });
clip('react_rage', 0.75, false, (t) => {
  const u = t / 0.75, k = ss(0, 0.12, u) * (1 - ss(0.75, 1, u)), shake = Math.sin(t * 40) * 0.45 * k * ss(0.1, 0.2, u); // fists down and shaking, head shaking no
  return lerpPose(GUARD, merge(RAGE, { Head: { r: [-0.25, shake, 0] }, Neck: { r: [-0.15, shake * 0.4, 0] }, LowerArmL: { r: [-1.25 + Math.abs(shake) * 0.3, 0, 0] }, LowerArmR: { r: [-1.25 + Math.abs(shake) * 0.3, 0, 0] } }), k);
});
const SWOON = merge(REST, { Hips: { p: [0, -0.06, 0.1] }, Spine: { r: [-0.4, 0, 0] }, Chest: { r: [-0.35, 0, 0] }, Neck: { r: [-0.3, 0, 0] }, Head: { r: [-0.45, 0, 0] },
  UpperArmL: { r: [0.25, 0, 0.75] }, LowerArmL: { r: [-0.3, 0, 0] }, HandL: { r: [0.4, 0, 0] }, UpperArmR: { r: [0.25, 0, -0.75] }, LowerArmR: { r: [-0.3, 0, 0] }, HandR: { r: [0.4, 0, 0] },
  UpperLegL: { r: [-0.15, 0, 0.1] }, LowerLegL: { r: [0.35, 0, 0] }, UpperLegR: { r: [-0.15, 0, -0.1] }, LowerLegR: { r: [0.35, 0, 0] } });
clip('react_bliss', 0.85, false, (t) => {
  const u = t / 0.85, k = ss(0, 0.15, u) * (1 - ss(0.75, 1, u)), sway = Math.sin(t * 9) * 0.12 * k; // head back, chest arched, arms open, a happy sway
  return lerpPose(GUARD, merge(SWOON, { Hips: { p: [sway * 0.2, -0.06, 0.1], r: [0, sway, sway * 0.5] }, Head: { r: [-0.45, -sway, 0] } }), k);
});
// the creep's flash: the coat's fronts go with his hands. The front edge (x, z off the middle at the lapel and where he holds it, measured from the mesh by tools/check-garments.mjs)
const COAT_EDGE = { top: [0.04, 0.12], hold: [0.055, 0.18] };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qrot3 = (q, v) => { const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qconj(q)); return [r[0], r[1], r[2]]; };
const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((x) => x / l); };
const qfrom = (a, b) => { const A = norm(a), B = norm(b), c = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; return qnorm([c[0], c[1], c[2], 1 + dot3(A, B)]); };
const qtoward = (q, k) => { const d = q[3] < 0 ? -1 : 1; return qnorm([q[0] * d * k, q[1] * d * k, q[2] * d * k, 1 - k + q[3] * d * k]); }; // from no turn, a share k of the way to q
/** the palm in the chest's frame for a pose */
function gripOf(T, pose, sd) {
  const qU = quat(pose['UpperArm' + sd]?.r ?? [0, 0, 0]), qL = quat(pose['LowerArm' + sd]?.r ?? [0, 0, 0]);
  return add(T['UpperArm' + sd], qrot3(qU, add(T['LowerArm' + sd], qrot3(qL, add(T['Hand' + sd], [0, -0.05, 0])))));
}
/** a bone's place and turn in the model for a pose, and a point carried by it (the root's scale left out: only the creep, scale 1, asks) */
function fkOf(T, pose, name) {
  const par = PARENT[name], lq = pose[name]?.r ? quat(pose[name].r) : [0, 0, 0, 1], o = pose[name]?.p ?? [0, 0, 0];
  if (par === -1) return { p: add(T[name], o), q: lq };
  const P = fkOf(T, pose, par);
  return { p: add(P.p, qrot3(P.q, T[name])), q: qmul(P.q, lq) };
}
const fkPoint = (F, v) => add(F.p, qrot3(F.q, v));
/**
 * The coat's fronts in a pose. Skin weights are fixed, so these bones wear two transforms: closed they do what the old weights did (the chest, the hips, a share of the thigh, so the skirt goes
 * with the leg in every clip and on a ragdoll), and in the flash all of them leave for the hand: the front edge runs in a straight line from the lapel to his palm and
 * below the grip the coat hangs straight down from it. Keyed in every clip of his, so an interrupted flash closes when the next clip fades in.
 */
function coatPose(sp, T, clipName, t, pose) {
  if (!sp.flashCoat) return pose;
  const o = { ...pose }, u = clipName === 'flash' && BRAWLER_PROP !== 'stuckcoat' ? ss(0.4, 0.5, t) * (1 - ss(0.84, 1.05, t)) : 0;
  const Hips = fkOf(T, pose, 'Hips'), Chest = fkOf(T, pose, 'Chest'), share = BRAWLER_PROP === 'stiffskirt' ? 0 : 1;
  for (const sd of ['L', 'R']) {
    const Thigh = fkOf(T, pose, 'UpperLeg' + sd), thighLocal = pose['UpperLeg' + sd]?.r ? quat(pose['UpperLeg' + sd].r) : [0, 0, 0, 1];
    const lapel = fkPoint(Chest, T['CoatUpper' + sd]), palm = fkPoint(fkOf(T, pose, 'Hand' + sd), [0, -0.05, 0]);
    // the bind places: lapel (in the chest's frame at rest), grip, hem and waist, relative to the lapel and the grip
    const b0 = { Hips: T.Hips, Thigh: add(T.Hips, T['UpperLeg' + sd]) }, bLapel = add(add(add(T.Hips, T.Spine), T.Chest), T['CoatUpper' + sd]), bWaist = add(T.Hips, T['CoatWaist' + sd]), bGrip = add(b0.Thigh, T['CoatGrip' + sd]), bHem = add(b0.Thigh, T['CoatHem' + sd]);
    const line = qfrom(sub(bGrip, bLapel), sub(palm, lapel)), I = [0, 0, 0, 1];
    const wants = {
      Upper: { par: Chest, closed: { p: lapel, q: Chest.q }, open: { p: lapel, q: line } },
      Waist: { par: Hips, closed: { p: fkPoint(Hips, T['CoatWaist' + sd]), q: Hips.q }, open: { p: add(lapel, qrot3(line, sub(bWaist, bLapel))), q: line } },
    };
    const thighShare = (bind, k) => { const q = qmul(Hips.q, qtoward(thighLocal, k * share)); return { p: add(Thigh.p, qrot3(q, sub(bind, b0.Thigh))), q }; }; // a share of the thigh about the hip joint
    wants.Skirt = { par: Thigh, closed: thighShare(bGrip, 0.6), open: { p: add(lapel, qrot3(line, sub(bGrip, bLapel))), q: line } }; // above the grip: on the line to the hand
    for (const [n, bind, k] of [['Grip', bGrip, 0.7], ['Hem', bHem, 1]]) wants[n] = { par: Thigh, closed: thighShare(bind, k), open: { p: add(palm, sub(bind, bGrip)), q: I } }; // below it: hanging
    for (const [n, w] of Object.entries(wants)) {
      const d = qmul(qconj(w.closed.q), w.open.q), q = qmul(w.closed.q, qtoward(d, u)), p = add(w.closed.p, mul(sub(w.open.p, w.closed.p), u)), ip = qconj(w.par.q);
      o['Coat' + n + sd] = { q: qmul(ip, q), tr: qrot3(ip, sub(p, w.par.p)) };
    }
  }
  return o;
}
function quat(r) { // rest-relative euler, q = qz * qy * qx
  const [x, y, z] = r;
  const qx = [Math.sin(x / 2), 0, 0, Math.cos(x / 2)], qy = [0, Math.sin(y / 2), 0, Math.cos(y / 2)], qz = [0, 0, Math.sin(z / 2), Math.cos(z / 2)];
  const m = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  return m(qz, m(qy, qx));
}

// ── the body ────────────────────────────────────────────────────────────
const hexRaw = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const hex = (h) => hexRaw(h).map((c) => Math.pow(c, 2.2));
const TEX = process.env.BRAWLER_TEX_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'textures');
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
const wrapA = (a) => { a = ((a + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; return a; }; // -PI..PI
const FRONT = PI / 2, BACK = -PI / 2; // loft angles: +Z is the front
/** a soft fold pattern: narrow ridges at the given heights, stronger on one side (angle) */
const folds = (y, a, list) => { let m = 0; for (const [fy, amp, w, side, sw] of list) m += amp * gauss(y - fy, w) * (side == null ? 1 : 0.35 + 0.65 * gauss(wrapA(a - side), sw ?? 1.2)); return m; };
const noise1 = (x, s) => { const i = Math.floor(x), f = x - i, h = (n) => { let v = Math.imul(n ^ s, 0x27d4eb2d); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return (v >>> 0) / 4294967296; }; const u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u); };

function build(sp) {
  const m = new SkinMesh(); m.lod = 0.5; // the fixed street camera: a body is at most about 400 pixels tall (B-PT19)
  const { world } = skeleton(sp);
  const { hero } = sp;
  // Keep all the cross sections at the shoulder, elbow and knee of playable rigs.
  const bodyLod = hero ? .72 : .5;
  m.lod = bodyLod;
  const B = (n) => world[n];
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const W = sp.width ?? 1, AR = (sp.arm ?? 1) * 0.86, LG = (sp.leg ?? 1) * 0.88, HS = headScale(sp), HL = HS / 0.84, HN = (sp.hand ?? 1.35) * 0.8, belly = sp.belly ?? 0, chest = sp.chest ?? 1;
  const sw = shoulder(sp), hw = sp.hw ?? 0.1;
  const yH = B('Hips')[1], yS = B('Spine')[1], yC = B('Chest')[1], yN = B('Neck')[1], yHd = B('Head')[1];
  const ySh = B('UpperArmL')[1], yEl = B('LowerArmL')[1], yWr = B('HandL')[1];
  const yHip = B('UpperLegL')[1], yKn = B('LowerLegL')[1], yAn = B('FootL')[1];

  // ── the gut: a real belly, not a lump on the front: it starts under the ribs, runs full and round to a crease over the belt with its weight
  // low, sagging just above the belt and turning back under to the waistband; it is as wide as it is deep (the flanks and love handles grow
  // with it) and the lower back sways forward to carry it. The rings themselves grow, so every garment and the skin follow it.
  const SACK = BRAWLER_PROP === 'sack'; // the control tests/brawler-heads.mjs must see fail: the belly as a narrow sack at the very front
  const gutFold = yH + 0.078, gutTop = yC + 0.04, gutPeak = gutFold + 0.4 * (gutTop - gutFold), flankPeak = gutFold + 0.34 * (gutTop - gutFold);
  const gutAt = (y, peak) => { // 0..1 up the front: a full round under the peak (it meets the crease square on), a long easy slope above it
    if (y <= gutFold || y >= gutTop) return 0;
    if (y < peak) return Math.sqrt(1 - Math.pow((peak - y) / (peak - gutFold), 2));
    const u = (y - peak) / (gutTop - peak); return Math.pow(1 - u * u, 1.5);
  };
  const gutD = SACK ? 0 : belly * 0.038, gutW = gutD * 0.36, swayD = Math.min(0.02, gutD * 0.2);
  const softChest = sp.softChest ?? 0;
  // ── skin weights by position ──
  const torsoW = (P, a) => {
    const y = P[1], ax = Math.abs(P[0]), sd = P[0] >= 0 ? 'L' : 'R';
    let w = [];
    const tHS = ss(yH + 0.02, yS + 0.04, y), tSC = ss(yS + 0.04, yC + 0.02, y), tCN = ss(yN - 0.03, yN + 0.04, y);
    w.push([BI.Hips, 1 - tHS], [BI.Spine, tHS * (1 - tSC)], [BI.Chest, tSC * (1 - tCN)], [BI.Neck, tCN]);
    // the belly moves with its spring bone
    if (belly > 0) { const kb = SACK ? 0.85 * gauss(y - (yS - 0.02), 0.12) * Math.pow(Math.max(0, Math.sin(a)), 2) : Math.min(0.9, 0.85 * ss(gutFold - 0.03, gutFold + 0.07, y) * ss(gutTop + 0.01, gutPeak + 0.02, y) + 0.14 * softChest / 0.16 * gauss(y - (yC + 0.035), 0.05)) * ss(-0.35, 0.75, Math.sin(a)); w = w.map(([b, x]) => [b, x * (1 - kb)]); w.push([BI.Belly, kb]); }
    // shoulders follow the arm a little; the seat follows the thighs a little
    const ka = (hero ? .26 : .55) * ss(sw - 0.08, sw + 0.02, ax) * ss(ySh - 0.12, ySh - 0.02, y) * (1 - ss(ySh + 0.05, ySh + 0.1, y) * 0.5);
    if (ka > 0) { w = w.map(([b, x]) => [b, x * (1 - ka)]); w.push([BI['UpperArm' + sd], ka]); }
    const kl = 0.45 * ss(yHip + 0.05, yHip - 0.08, y) * ss(0.02, 0.1, ax);
    if (kl > 0) { w = w.map(([b, x]) => [b, x * (1 - kl)]); w.push([BI['UpperLeg' + sd], kl]); }
    return w;
  };
  const armW = (P, side) => {
    const y = P[1], sd = side;
    // Anchor the deltoid on the chest. Blend the inside of the elbow
    // over a longer span than the point on the outside of the joint.
    const d = hero ? .027 + .048 * ss(-.035, .04, P[2]) : .04;
    // Keep the inner edge of the shoulder anchored at the clavicle.
    const cap = ss(sw-.065,sw+.04,Math.abs(P[0]));
    // Let the anterior shoulder turn with the humerus. A vertical
    // blend alone folds the front of the arm over itself in extension.
    const front = ss(-.068,.049,P[2])*ss(sw-.075,sw-.031,Math.abs(P[0]));
    const a = hero ? ss(ySh + .014 + .036*cap + .066*front,
                       ySh - .131 + .05*cap + .106*front, y) : ss(ySh + .07, ySh - .05, y);
    const b = ss(yEl + d, yEl - d, y), c = ss(yWr + .03, yWr - .02, y);
    if (hero && y > ySh-.14) {
      const support = 4*a*(1-a)*(.32+.68*cap);
      return [[BI.Chest,(1-support)*(1-a)],[skinJoints['Deltoid'+sd],support],
        [BI['UpperArm'+sd],(1-support)*a]];
    }
    if (hero && Math.abs(y-yEl)<.09) {
      // The point of the elbow travels around the outside of the
      // forearm. Leave the softer inner crease free to compress.
      const support = ss(.09,.014,Math.abs(y-yEl))*ss(.026,-.023,P[2]);
      return [[BI['UpperArm'+sd],(1-support)*(1-b)],[skinJoints['Elbow'+sd],support],
        [BI['LowerArm'+sd],(1-support)*b]];
    }
    return [[BI.Chest, 1 - a], [BI['UpperArm' + sd], a * (1 - b)], [BI['LowerArm' + sd], a * b * (1 - c)], [BI['Hand' + sd], a * b * c]];
  };
  const legW = (P, side) => {
    const y = P[1], sd = side;
    const d = hero ? .033 + .056 * ss(.05, -.06, P[2]) : .05;
    // End the pelvis blend in the upper quarter of the thigh. Extending
    // it to mid-thigh puts a second bend in a fully extended kick.
    const outer = ss(.025,.165,Math.abs(P[0]));
    // Spread the weight across the seat without carrying the inner thigh
    // down with the pelvis. The centre seam ends 22 mm below the joint.
    const radial = Math.hypot(P[0]/.15,Math.max(0,yHip-.022-y)/.092);
    const seam = Math.min(1,radial);
    const a = hero ? Math.min(ss(yHip+.064, yHip-.096-.018*outer, y),seam) : ss(yHip+.07, yHip-.08, y);
    const b = ss(yKn + d, yKn - d, y), c = ss(yAn + .06, yAn, y);
    // Preserve the front of a bent knee with a half-angle joint. Let
    // the cloth fold freely on the inside of the bend.
    if (hero && Math.abs(y-yKn) < .106) {
      const cap = ss(.106, .008, Math.abs(y-yKn)) * ss(-.038, .035, P[2]);
      return [[BI['UpperLeg'+sd],(1-cap)*(1-b)], [skinJoints['Patella'+sd],cap],
        [BI['LowerLeg'+sd],(1-cap)*b]];
    }
    return [[BI.Hips, 1 - a], [BI['UpperLeg' + sd], a * (1 - b)], [BI['LowerLeg' + sd], a * b * (1 - c)], [BI['Foot' + sd], a * b * c]];
  };
  const headW = (P) => { const t = ss(yHd - 0.03, yHd + 0.04, P[1]); return [[BI.Neck, 1 - t], [BI.Head, t]]; };
  const tailW = (P, side) => { // coat skirts: hips at the waist, the spring bones toward the hem, a share of the thigh
    const y = P[1], sd = side, t = ss(yH - 0.02, yKn + 0.05, y), back = lerp(0.3, 1, ss(0.08, -0.08, P[2])); // front panels follow the thigh, the back the spring bone, blended round the side (a hard switch tore the side seam on kicks)
    return [[BI.Hips, 1 - t], [BI['Coat' + sd], t * 0.75 * back], [BI['UpperLeg' + sd], t * (1 - 0.75 * back)]];
  };

  // the creep's coat fronts: the front edge goes all the way with his hand, the side seam stays on the body, the collar stays on the neck
  const coatOpenW = (base, P, a) => {
    if (!sp.flashCoat) return base;
    const sd = P[0] >= 0 ? 'L' : 'R', k = ss(1.45, 0.62, Math.abs(wrapA(a - FRONT))) * ss(yN + 0.02, yN - 0.09, P[1]), yG = world['CoatGrip' + sd][1], yH0 = world['CoatHem' + sd][1];
    if (k <= 0) return base;
    const y = P[1], low = ss(yC + 0.02, yS - 0.02, y), skirt = ss(yHip + 0.12, yHip + 0.03, y), hang = ss(yG + 0.03, yG - 0.03, y), hem = ss(yG - 0.05, yH0 + 0.02, y);
    const line = k * (1 - hang), w = [[BI['CoatUpper' + sd], line * (1 - low)], [BI['CoatWaist' + sd], line * low * (1 - skirt)], [BI['CoatSkirt' + sd], line * low * skirt], [BI['CoatGrip' + sd], k * hang * (1 - hem)], [BI['CoatHem' + sd], k * hang * hem]];
    return [...base.map(([b, x]) => [b, x * (1 - k)]), ...w];
  };
  // ── the torso: rings from the crotch to the neck; pecs, glutes, belly, shoulder mass by angle ──
  const bw = 0.78 + 0.22 * W, bd = 0.85 + 0.15 * W, sws = sw / 0.2;
  const hN = headOf(sp, world).H, NECKR = hN.R * ((sp.hero ? 0.67 : 0.74) + 0.25 * ((sp.neck ?? 1) - 1) + 0.04 * (W - 1)), wkTop = sws * (0.92 + 0.08 * chest);
  // [y, half width, half depth, z offset, superellipse]
  const PROF = [[yHip - 0.08, 0.04, 0.045, 0, 2], [yHip - 0.05, 0.13, 0.095, 0, 2.2], [yHip, 0.172, 0.115, -0.005, 2.4], [yHip + 0.06, 0.18, 0.122, -0.008, 2.5],
    [yH + 0.07, 0.168, 0.112, -0.004, 2.5], [yS + 0.03, 0.152, 0.104, 0, 2.5], [yS + 0.11, 0.165, 0.112, 0.004, 2.6], [yC + 0.02, 0.19, 0.124, 0.008, 2.7],
    [yC + 0.09, 0.2, 0.13, 0.008, 2.8], [ySh - 0.06, 0.2, 0.124, 0.002, 2.9], [ySh - 0.02, sw * 1.05 / wkTop, 0.116, -0.002, 2.8], [ySh + 0.012, sw * 0.97 / wkTop, 0.102, -0.006, 2.5], [ySh + 0.038, sw * 0.8 / wkTop, 0.088, -0.012, 2.3],
    [yN + 0.0, NECKR * 1.42 / wkTop, 0.075, -0.016, 2.4], [yN + 0.035, NECKR * 1.08 / wkTop, 0.066, -0.016, 2.2]];
  // Shape the pelvis, ribcage and clavicles independently. The ribs
  // leave room for a relaxed upper arm between the chest and shoulder.
  if (hero) {
    const compact = sp.name === 'mika', broad = sp.name === 'dolly';
    const widths = [.034,.112,.156,.165,.148,.137,.148,.159,.169,.168];
    const depths = [.034,.078,.092,.102,.092,.085,.096,.109,.115,.098];
    for (let i=0; i<10; ++i) {
      PROF[i][1] = widths[i] * (compact ? .973 : broad ? 1.04 : 1);
      PROF[i][2] = depths[i] * (compact ? lerp(.98, 1.097, ss(2,5,i)) : 1);
      PROF[i][4] = 2.16;
    }
    PROF[10] = [ySh-.02, sw*.92/wkTop, .086,-.002,2.13];
    PROF[11] = [ySh+.012, sw*.835/wkTop,.081,-.004,2.1];
    PROF[12] = [ySh+.038, sw*.69/wkTop,.077,-.008,2.1];
    if (sp.top === 'tank') {
      // Spread the transition from the ribs to the trapezius over the
      // full yoke. A short step under the armhole kinks the binding.
      PROF[8][0] = ySh-.104;
      PROF[9] = [ySh-.060, sw*.945/wkTop, .104,.004,2.16];
      PROF[10][1] = sw*.98/wkTop;
      PROF[11][1] = sw*.94/wkTop;
      PROF[12][1] = sw*.78/wkTop;
    } else {
      // Carry the fabric out to the deltoid before dropping into the sleeve.
      PROF[11][1] = sw*.94/wkTop;
      PROF[12][1] = sw*.82/wkTop;
    }
  }
  const contours = hero && [1,2,3,4].map(i=>curve(PROF.map(r=>[r[0],r[i]])));
  const prof = (y) => {
    if (hero) return [y,...contours.map(c=>c(y))]; // interpolate the profile at y
    let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < y) i++;
    const A = PROF[i], Bq = PROF[i + 1], t = EASE.io(Math.max(0, Math.min(1, (y - A[0]) / (Bq[0] - A[0]))));
    return A.map((v, k) => lerp(v, Bq[k], t));
  };
  const torsoMod = (y, extra = 0, foldList = null) => (a) => {
    let k = 1 + extra;
    const s = Math.sin(a), c = Math.cos(a);
    const front = Math.max(0, s), back = Math.max(0, -s);
    k += (0.07 * chest + (hero ? .139 : .2) * FIG.bust) * gauss(y - (yC + 0.06 - 0.02 * FIG.bust), 0.06) * (gauss(wrapA(a - (FRONT - 0.5)), 0.42) + gauss(wrapA(a - (FRONT + 0.5)), 0.42)); // pecs, a bust
    k += 0.08 * gauss(y - (yHip + 0.03), 0.06) * (gauss(wrapA(a - (BACK - 0.5)), 0.5) + gauss(wrapA(a - (BACK + 0.5)), 0.5)); // seat
    if (SACK) k += belly * 0.3 * gauss(y - (yS - 0.01), 0.1) * Math.pow(front, 2.5);
    k += 0.07 * gutAt(y, gutPeak) * (gutD / 0.13) * Math.pow(front, 2); // the gut's front is rounder than its flanks
    // a soft chest on an out of shape man: soft tissue that hangs a little, a short round underside and a long slope above, flowing into the gut (not a bust)
    if (softChest) k += softChest * gauss(y - (yC + 0.035), y < yC + 0.035 ? 0.04 : 0.09) * (gauss(wrapA(a - (FRONT - 0.62)), 0.5) + gauss(wrapA(a - (FRONT + 0.62)), 0.5));
    k += 0.05 * gauss(y - (yC + 0.03), 0.07) * Math.pow(Math.abs(c), 3); // lats
    k -= 0.025 * gauss(y - yC, 0.15) * gauss(wrapA(a - BACK), 0.18); // the spine groove
    if (hero) {
      const bulk = sp.name === 'rook' || sp.name === 'dolly';
      // Flared upper back, two scapular planes and a valley down the
      // sternum. Taper from ribs through the obliques into the hips.
      k += (bulk ? .04 : .021) * gauss(y - yC, .124) * Math.abs(c) ** 3;
      k += .09 * gauss(y - yC - .08, .085) * back * gauss(Math.abs(c) - .52, .28);
      k -= .055 * gauss(y - yC - .06, .072) * front * gauss(c, .24);
      k -= .07 * gauss(y - yS - .04, .108) * back;
      k += (bulk ? .13 : .078) * gauss(y - yHip - .038, .075) * back;
      k += .009 * gauss(y - yH, .066) * Math.abs(c) ** 4;
      if (foldList) {
        const h = y-yH-.1;
        k += .014 * gauss(h, .106) * Math.sin(112*h + 2.8*c + 1.3*back);
      }
    }
    if (foldList) k += folds(y, a, foldList);
    return k;
  };
  // below the ribs the width follows the build; from the chest up it follows the shoulders, so arms never sink into it
  const FIG = { waist: 0.94, hip: 1, bust: 0, ...sp.fig };
  const figW = (y) => 1 - (1 - FIG.waist) * gauss(y - (yS + 0.06), 0.1) + (FIG.hip - 1) * gauss(y - (yHip + 0.04), 0.09);
  const figD = (y) => 1 - 0.55 * (1 - FIG.waist) * gauss(y - (yS + 0.06), 0.1);
  const ringAt = (y, k = 1, kz = 1, add = 0, mod = null) => { const p = prof(y); const u = ss(yS + 0.05, yC + 0.06, y); const wk = lerp(bw, sws * (0.92 + 0.08 * chest), u); const g = gutAt(y, gutPeak) * gutD, sway = swayD * gauss(y - (yS + 0.01), 0.08); return { c: [0, y, p[3] + (g + sway) / 2], U: X, V: Z, ru: p[1] * wk * k * figW(y) + add + gutW * gutAt(y, flankPeak), rv: p[2] * bd * (1 + (chest - 1) * 0.6 * u) * kz * figD(y) + add + (g - sway) / 2, e: lerp(p[4], 2.08, Math.min(1, g / 0.05)), mod }; };
  // bare skin over the chest: collarbones running out from the notch at the throat, the notch itself
  const clavicle = (y, a) => { const da = Math.abs(wrapA(a - FRONT)), yc = yN - 0.035 + 0.022 * da; return 0.035 * gauss(y - yc, 0.011) * ss(0.12, 0.3, da) * ss(1.5, 1.05, da) - 0.05 * gauss(da, 0.2) * gauss(y - (yN - 0.012), 0.016); };
  const skinUpper = (y0) => { const l0 = m.lod; m.lod = 1; m.loft('skin', ys(y0, yN + 0.035, 0.013).map((y) => ringAt(y, 1, 1, 0, (a) => torsoMod(y)(a) + clavicle(y, a))), { n: 30, weights: (k, P, a) => torsoW(P, a), tile: 0.5 }); m.lod = l0; };
  const ys = (y0, y1, step = 0.025) => { const n = Math.max(1, Math.round((y1 - y0) / step)), r = []; for (let i = 0; i <= n; i++) r.push(y0 + ((y1 - y0) * i) / n); return r; };

  const top = BRAWLER_PROP === 'tanktop' && sp.top === 'cutoff' ? 'tank' : sp.top ?? 'tee', bottom = sp.bottom ?? 'jeans';
  const cutoff = top === 'cutoff', gutHem = gutD > 0.08; // a gut big enough to carry the shirt up: the hem rides over it (the jeans stay under the overhang)
  const waist = yH + (sp.name === 'mika' ? .123 : .06); // where trousers end and the top begins
  const shirtMat = sp.shirtMat ?? 'shirt', shirtTile = sp.shirtTile ?? 0.5; // a 1 m tile: a print or stains laid out once round the torso
  const tuck = sp.tuck ?? (!!sp.tiedSleeves || hero);
  const topUV = hero ? (p,k,j,n,a)=>[a/(2*PI),(p[1]-.94)/.72] : null;
  const legUV = hero ? (p,k,j,n,a)=>[a/(2*PI),p[1]/1.2] : null;
  const spareUV = hero ? (p,k,j,n)=>[j/n,.964+.02*p[1]] : null;
  // Mapping a whole atlas around the tiny shoulder crown or across
  // a 1 cm ribbon averages the adjacent colours into the mip sample.
  const sleeveUV = p => [.5+.78*p[0]+.61*p[2],.988+.04*(p[1]-ySh)];
  const bindingUV = (p,k,j,n)=>[n>24 ? j/n : .5+.78*p[0]+.61*p[2],.952+.012*Math.min(1,k/8)];
  // trousers over the pelvis
  const pantsFolds = [[waist - 0.03, 0.02, 0.012, FRONT, 1.0], [yHip - 0.02, 0.025, 0.015, FRONT, 0.6]];
  const briefs = bottom === 'briefs', bandTop = yHip + 0.085, sagBand = (a) => -0.012 * (0.5 + 0.5 * Math.sin(a)) - 0.006 * Math.cos(a * 2); // the waistband has given up
  if (briefs) { // bare legs and old white briefs: a band that sags under the belly, a slip of pale gut between it and the tucked shirt
    m.loft('pants', [...ys(PROF[0][0], bandTop - 0.026).map((y) => ({ ...ringAt(y, 1.03, 1.04, 0.004), dy: y > yHip ? sagBand : undefined })),
      ...[[-0.022, 1.045, 0.008], [-0.019, 1.055, 0.011], [-0.002, 1.055, 0.011], [0, 1.03, 0.005]].map(([d, k, ad]) => ({ ...ringAt(bandTop + d, k, k, ad), dy: sagBand }))], { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
    m.loft('skin', [...ys(bandTop - 0.03, waist + 0.02, 0.016).map((y) => ringAt(y, 1, 1, 0, torsoMod(y)))], { n: 24, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
  } else if (hero) {
    // Both trouser legs join this band at a common seam above the hips.
    const rise = ys(yHip+.066,waist,.014).map(y=>ringAt(y,1.04,1.05,.006,torsoMod(y)));
    const lod = m.lod; m.lod = 1;
    m.loft('pants',rise,{n:32,weights:(k,p,a)=>torsoW(p,a),uvFn:legUV});
    if (bottom==='tight') {
      const cuff = ys(waist-.046,waist+.004,.012).map(y=>ringAt(y,1.05,1.06,.008,torsoMod(y)));
      m.loft('pants',cuff,{n:32,weights:(k,p,a)=>torsoW(p,a),uvFn:spareUV});
    }
    m.lod = lod;
  } else
  m.loft(bottom === 'none' ? 'skin' : 'pants', [...ys(PROF[0][0], waist).map((y) => ringAt(y, 1.04, 1.05, 0.006, torsoMod(y, 0, pantsFolds))), ...(gutHem ? [{ ...ringAt(gutFold, 1.0, 1.0, 0), c: [0, gutFold + 0.03, prof(gutFold)[3]] }] : [])], { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.5, uvFn:legUV });
  // the upper body: a shirt from the waist up (bare skin for none), with a hem that flares and waist folds
  const shirtTop = top === 'tank' ? ySh - (hero ? .112 : .02) : yN;
  const crew = cutoff || gutHem, dip = (y) => (a) => -0.02 * ss(yN - 0.05, yN, y) * gauss(wrapA(a - FRONT), 0.85); // a crew neck: it dips at the front of the throat
  const hemY = tuck ? waist : waist - 0.06;
  const shirtFolds = [[hemY + 0.06, 0.018, 0.012, FRONT, 1.2], [hemY + 0.12, 0.014, 0.012, FRONT + 0.6, 0.6], [hemY + 0.1, 0.012, 0.012, FRONT - 0.7, 0.6], [yC - 0.02, 0.01, 0.015, null]];
  if (top === 'none') { m.loft('skin', ys(waist - 0.01, ySh - 0.03).map((y) => ringAt(y, 1, 1, 0, torsoMod(y))), { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.5 }); skinUpper(ySh - 0.03); }
  else {
    if (gutHem) {
      // the tee over a big gut: it drapes from the chest, is pulled up in front (the hem climbs the flanks to the crease and turns under the overhang) and
      // hangs over the belt at the back. Texture: once round whatever the girth, and up the cloth's own length, so stains stay whole and lie on the belly
      const hemBack = waist - 0.055, hemQ = (a) => lerp(0.08, 1, ss(1, -0.6, Math.sin(a)));
      const gf = [[gutFold + 0.03, 0.012, 0.012, FRONT - 1.05, 0.45], [gutFold + 0.05, 0.012, 0.014, FRONT + 1.1, 0.45], [gutPeak + 0.09, 0.008, 0.016, FRONT - 1.0, 0.5], [gutPeak + 0.07, 0.008, 0.016, FRONT + 0.95, 0.5], [yC - 0.02, 0.008, 0.015, null]];
      const hang = (y) => lerp(1, 0, ss(gutFold, gutFold + 0.1, y));
      const smile = (y) => (a) => { const sn = Math.sin(a); return 0.028 * (1 - Math.pow((Math.min(y, gutPeak) - gutFold) / (gutPeak - gutFold), 1.5)) * ss(1, 0.5, sn) * ss(-0.3, 0.4, sn); }; // the crease climbs each side of the belly, so it hangs lowest in the middle
      const ringS = (y) => { const h = hang(y), sm = smile(y), dp = dip(y); return { ...ringAt(y, lerp(1.05, 1.07, h), lerp(1.06, 1.08, h), lerp(0.01, 0.014, h), torsoMod(y, 0, gf)), dy: (a) => sm(a) + dp(a) }; };
      const below = (y) => ({ ...ringS(y), dy: (a) => (gutFold - y) * (1 - hemQ(a)) + smile(gutFold)(a) });
      const rings = [{ ...below(hemBack), ru: ringAt(hemBack, 1.03, 1.03, 0).ru, rv: ringAt(hemBack, 1.03, 1.03, 0).rv }, below(hemBack - 0.003), below(hemBack + 0.03), below(gutFold - 0.002),
        ...[0.012, 0.05, 0.13, 0.25, 0.42, 0.62, 0.82].map((t) => ringS(gutFold + t * (gutPeak - gutFold))), ...ys(gutPeak, shirtTop, 0.028).map(ringS)];
      const along = (sn) => { const o = [0]; let d = 0; const pt = (r) => [r.c[1], r.c[2] + sn * r.rv * (r.mod ? r.mod(sn > 0 ? FRONT : BACK) : 1)]; for (let i = 1; i < rings.length; i++) { const A = pt(rings[i - 1]), Bq = pt(rings[i]); d += Math.hypot(Bq[0] - A[0], Bq[1] - A[1]); o.push(d); } return o; };
      const vF = along(1), vB = along(-1), l0 = m.lod; m.lod = 1;
      m.loft(shirtMat, rings, { n: 32, weights: (k, P, a) => torsoW(P, a), uvFn: (p, k, j, n, a) => [j / n, lerp(vB[k], vF[k], ss(-0.5, 0.9, Math.sin(a))) / shirtTile] });
      m.lod = l0;
    } else {
    // a sleeveless man's top is a T-shirt with the sleeves cut off: it hangs loose from the chest, over the belt, to the hip
    const loose = (y) => (cutoff ? (hero ? .28 : 1) * ss(yC + .03, yS - .02, y) : 0);
    const rings = ys(hemY, shirtTop).map((y) => ({ ...ringAt(y, 1.05 + 0.09 * loose(y), 1.06 + 0.07 * loose(y), 0.01 + 0.017 * loose(y), torsoMod(y, 0, shirtFolds)), e: cutoff ? lerp(prof(y)[4], 2.1, loose(y)) : prof(y)[4], dy: cutoff ? dip(y) : undefined }));
    rings.unshift({ ...ringAt(hemY, 1.06 + 0.09 * loose(hemY), 1.07 + 0.07 * loose(hemY), 0.008 + 0.017 * loose(hemY), torsoMod(hemY)), e: cutoff ? 2.1 : prof(hemY)[4], c: [0, hemY - 0.005, prof(hemY)[3]] });
    if (hero && top !== 'tank') {
      // Turn the last row of the shirt into a continuous ribbed collar.
      // The front of the crew neck keeps its dip through the entire fold.
      for (const [rise, radius] of [[.006,1.52],[.012,1.36],[.012,1.13],[.005,.83]]) {
        rings.push({c:[0,yN+rise,-.015],U:X,V:Z,ru:NECKR*radius,rv:NECKR*radius*.93,
          e:2.2,dy:crew ? dip(yN) : undefined});
      }
    }
    m.loft(shirtMat, rings, { n: hero ? 46 : 32, weights: (k, P, a) => torsoW(P, a), tile: shirtTile, uvFn:topUV });
    if (hero && cutoff) {
      const collar = rings.slice(-4).map(r=>({...r,ru:r.ru+.002,rv:r.rv+.002,c:add(r.c,[0,.002,0])}));
      m.loft(shirtMat,collar,{uvFn:bindingUV,n:46,weights:(k,p,a)=>torsoW(p,a)});
      // Contrasting bound hem and inset panels down the sides of the knit.
      for (const side of [0,PI]) {
        const inset = rings.filter(r=>r.c[1]<ySh-.08).map(r=>{
          const w=.12+.27*ss(yS,ySh,r.c[1]);
          return {...r,ru:r.ru+.005,rv:r.rv+.005,arc:[side-w,side+w]};
        });
        m.loft('pad',inset,{n:8,arc:inset[0].arc,weights:(k,p,a)=>torsoW(p,a)});
      }
      m.loft('band',rings.slice(0,3).map(r=>({...r,ru:r.ru+.009,rv:r.rv+.009})),
        {n:32,weights:(k,p,a)=>torsoW(p,a)});
    }
    }
    if (top === 'tank') { // straps over the shoulders and skin above
      if (!hero) skinUpper(shirtTop - .02);
      if (hero) {
        // Each half of the yoke climbs from the ribcage, opens at
        // the armhole and returns over the shoulder. Binding follows
        // the same arc as the main cloth, including the scoop neck.
        const binding = sp.name === 'dolly' ? 'pants' : 'band';
        const athletic = sp.name === 'mika';
        const scoopStart = front=>front ? shirtTop+(athletic ? .049 : .031) : ySh-.032;
        const panel = (y, side, front, trim) => {
          const u = ss(shirtTop, ySh+.056, y);
          const outer = (.37 + .13*u)*ss(shirtTop-.016, ySh-.042, y);
          const edge = trim ? .002 : 0;
          const r = ringAt(y, 1.05, 1.06, .012+edge, torsoMod(y));
          const hw = sp.name === 'mika' ? .083 : .094;
          // A quarter ellipse leaves a horizontal tangent at centre front.
          const t = Math.max(0,Math.min(1,(y-scoopStart(front))/(ySh+.04-scoopStart(front))));
          const width = hw * Math.sqrt(athletic ? t*(2-t) : ss(scoopStart(front),ySh+.04,y));
          const inner = Math.acos(Math.min(.79,(width/r.ru)**(r.e*.5)));
          r.rv += .008*u;
          const a = side > 0 ? 0 : PI, d = side*(front ? 1 : -1);
          const band = athletic ? Math.min(.098,.21*(inner-outer)) : .070;
          const arc = [a+d*(trim ? inner-band : outer), a+d*inner].sort((a,b)=>a-b);
          // Wrap both halves onto one shoulder seam. Use the same position
          // and skin weights at the ridge so it stays closed in a raised guard.
          const turn = ss(ySh-.066,ySh+.032,y);
          return {...r, arc, shape(p,theta) {
            const f = (inner-(theta-a)*d)/(inner-outer);
            const x = lerp(hw+.005,sw*(athletic ? .95 : .88),f);
            if (athletic && trim) {
              // Drop the binding below the bottom of the scoop, keeping
              // its two ends joined on the centreline.
              const edgeT = (inner-(theta-a)*d)/band;
              const drop = edgeT*(1-ss(0,.58,t));
              if (drop > 0) {
                const h = y-.013*drop, angle = theta+d*band*drop;
                const under = ringAt(h,1.05,1.06,.012+edge,torsoMod(h));
                const size = under.mod(angle);
                const power = x=>Math.sign(x)*Math.abs(x)**(2/under.e);
                p[0] = under.ru*size*power(Math.cos(angle));
                p[1] = h;
                p[2] = under.c[2]+(under.rv+.008*ss(shirtTop,ySh+.056,h))*size*power(Math.sin(angle));
              }
            }
            // Carry the top of the strap over a rounded shoulder.
            // Join front and back at the crest with a horizontal tangent.
            const phase = (ySh+.071-y)*PI/(2*.137);
            const crest = (athletic ? .070 : .075) - .022*f + edge;
            const depth = (athletic ? .104 : .120) - .044*f + edge;
            p[0] = lerp(p[0],side*x,turn);
            p[1] = lerp(p[1], ySh-.058 + (crest+.058)*Math.cos(phase),turn);
            p[2] = lerp(p[2],-.011+(front ? 1 : -1)*depth*Math.sin(phase),turn);
          }};
        };
        for (const side of [-1,1]) for (const front of [true,false]) {
          for (const trim of [false,true]) {
            const start = trim ? scoopStart(front) : shirtTop-.024;
            const levels = ys(start,ySh+.071,.009);
            if (athletic) {
              const bottom = scoopStart(front);
              levels.push(bottom+.001,bottom+.004);
              if (!trim) levels.push(bottom);
              levels.sort((a,b)=>a-b);
            }
            const rr = levels.map(y=>panel(y,side,front,trim));
            m.loft(trim ? binding : shirtMat,rr,{
              n:trim ? 5 : 19,arc:rr[0].arc,weights:(k,p,a)=>torsoW(p,a),uvFn:trim ? null : topUV
            });
          }
        }
      } else { const yS1 = ySh + 0.044, strapP = (ac) => { const r = ringAt(yS1, 1, 1, 0.006), sc = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e); return [r.ru * sc(Math.cos(ac), r.e), yS1 + 0.004, r.c[2] + r.rv * sc(Math.sin(ac), r.e)]; };
      for (const ac of [0.72, -0.72, PI - 0.72, -PI + 0.72]) // straps: front and back, left and right, an even width
        m.loft(shirtMat, ys(shirtTop - 0.03, yS1, 0.012).map((y) => { const r = ringAt(y, 1, 1, 0.006, torsoMod(y)), w = 0.016 / Math.max(0.05, r.ru); return { ...r, arc: [ac - w, ac + w] }; }), { n: 3, arc: [ac - 0.1, ac + 0.1], weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
      for (const [af, ab] of [[0.72, -0.72], [PI - 0.72, -PI + 0.72]]) m.capsule(shirtMat, strapP(af), strapP(ab), 0.0075, 0.0075, { weights: (t, P) => torsoW(P, FRONT), n: 5, caps: 1, rings: 2, ratio: 0.5 }); }
    } else if (!hero) { // a collar
      m.loft(shirtMat, [ringAt(yN - 0.02, 1.0, 1.0, 0.012), ringAt(yN + 0.002, 1.0, 1.0, 0.016), ringAt(yN + 0.012, 0.96, 0.96, 0.012)].map((r) => (crew ? { ...r, dy: dip(yN) } : r)), { n: 24, weights: (k, P, a) => torsoW(P, a), tile: 0.3, uvFn:spareUV });
    }
  }
  if (sp.tiedSleeves) { // the coverall's top half peeled down: its sleeves round the waist, knotted in front, the ends hanging
    if (hero) m.loft('pants',ys(waist-.065,waist+.012,.01).map(y =>
      ringAt(y,1.075,1.08,.016,torsoMod(y))),{n:28,weights:(k,p,a)=>torsoW(p,a)});
    const yw = waist - 0.015, rg = ringAt(yw, 1.04, 1.05, 0.012), rx = rg.ru, rz = rg.rv, cz = rg.c[2];
    const onW = [[BI.Hips, 1]], E = (a) => [rx * Math.cos(a), yw + 0.012 * Math.sin(a * 2), cz + rz * Math.sin(a)];
    for (const sd of [1, -1]) {
      for (let i = 0; i < 9; i++) {
        const a0 = PI / 2 + sd * (1 - i / 9) * 2.7, a1 = PI / 2 + sd * (1 - (i + 1) / 9) * 2.7;
        m.capsule('pants', E(a0), E(a1), 0.03, 0.03, { weights: () => onW, n: 10, caps: 2, rings: 1, ratio: 0.75 });
      }
      const k = E(PI / 2), tip = add(k, [sd * 0.06, -0.25, 0.025]);
      m.capsule('pants', add(k, [sd * 0.012, -0.012, 0.012]), tip, 0.028, 0.04, { weights: (t) => [[BI.Hips, 1 - t * 0.5], [BI[sd > 0 ? 'UpperLegL' : 'UpperLegR'], t * 0.5]], n: 10, caps: 2, rings: 4, ratio: 0.55 });
    }
    m.ellipsoid('pants', add(E(PI / 2), [0, -0.005, 0.016]), 0.036, 0.03, 0.028, { weights: () => onW, steps: 6, n: 12 });
  }
  if (sp.belt) {
    const bk = gutHem ? 0.035 : 0, ba = gutHem ? 0.007 : 0; // under a tee that hangs over it, the belt lies flatter
    m.loft('belt', [ringAt(waist - 0.035, 1.07 - bk, 1.08 - bk, 0.016 - ba), ringAt(waist - 0.03, 1.09 - bk, 1.1 - bk, 0.02 - ba), ringAt(waist + 0.005, 1.09 - bk, 1.1 - bk, 0.02 - ba), ringAt(waist + 0.01, 1.07 - bk, 1.08 - bk, 0.016 - ba)], { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    const p = prof(waist - 0.012);
    m.ellipsoid('buckle', [0, waist - 0.012, p[2] * bd * 1.1 + 0.022 + p[3]], 0.032, 0.024, 0.008, { bone: BI.Hips, steps: 4, n: 10, e: 3 });
  }
  // open garments over the top: jackets, vests, coats (double sided, the front left open), armour plates
  const outer = sp.outer;
  if (outer) {
    const open = sp.openFront ?? 0.38, kind = sp.outerKind ?? 'jacket';
    const y0 = kind === 'vest' || kind === 'jacket' || kind === 'hivis' ? waist - 0.07 : waist - 0.02;
    const y1 = ySh + 0.04;
    const of = [[y0 + 0.08, 0.02, 0.014, FRONT, 0.8], [yC - 0.05, 0.016, 0.02, FRONT - 0.9, 0.5], [yC - 0.02, 0.016, 0.02, FRONT + 0.9, 0.5], [y0 + 0.2, 0.012, 0.015, BACK, 1]];
    // a vest on bare skin lies on the body (worn over a shirt it stands off it by the shirt's thickness)
    const bareVest = kind === 'vest' && (sp.top ?? 'tee') === 'none', ek = bareVest ? [1.05, 1.07, 0.012] : [1.1, 1.13, 0.024];
    const rings = ys(y0, y1).map((y) => ringAt(y, ek[0], ek[1], ek[2] + 0.01 * ss(yC, y0, y), torsoMod(y, 0, of)));
    rings.push({ ...ringAt(yN + 0.01, 1.02, 1.02, 0.02), c: [0, yN + 0.01, prof(yN)[3] - 0.01] });
    rings.push({ ...ringAt(yN + 0.055, 1.25, 1.25, 0.03), c: [0, yN + 0.055, prof(yN)[3] - 0.015] }); // the collar stands and rolls out
    m.loft('outer', rings, { n: 36, arc: [FRONT + open, FRONT - open + PI * 2], weights: (k, P, a) => coatOpenW(torsoW(P, a), P, a), tile: 0.5 });
    if (kind === 'hivis') for (const y of [yS + 0.06, yC + 0.06]) m.loft('reflect', [ringAt(y - 0.018, 1.1, 1.13, 0.028), ringAt(y + 0.018, 1.1, 1.13, 0.028)].map((r) => ({ ...r, mod: torsoMod(r.c[1]) })), { n: 36, arc: [FRONT + open, FRONT - open + PI * 2], weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    if (kind === 'longcoat' || kind === 'tailcoat') { // skirts below the waist (tails are split at the back)
      const yb = kind === 'tailcoat' ? yKn + 0.02 : yKn + (sp.coatHem ?? -0.1);
      const rr = ys(yb, waist - 0.01, 0.03).reverse().map((y) => { const t = ss(waist, yb, y); const r = ringAt(Math.max(y, PROF[1][0]), 1.12 + 0.18 * t, 1.18 + 0.2 * t, 0.03 + 0.035 * t, torsoMod(Math.max(y, PROF[1][0]), 0, [[y, 0, 1, null]])); r.c = [0, y, r.c[2] - (sp.flashCoat ? 0.03 : 0.01) * t]; if (sp.flashCoat) r.rv += 0.012 * t; /* his hangs off the seat, clear of bare calves */ r.ru = Math.max(r.ru, prof(yHip)[1] * bw * 1.12 + 0.03 + 0.06 * t); r.rv = Math.max(r.rv, prof(yHip)[2] * bd * 1.15 + 0.03 + 0.05 * t); r.mod = (a) => 1 + 0.03 * Math.sin(a * 7 + y * 9) * t; return r; });
      if (kind === 'tailcoat') { m.loft('outer', rr, { n: 12, arc: [BACK + 0.06, BACK + 1.6], weights: (k, P) => tailW(P, 'L'), tile: 0.5 }); m.loft('outer', rr, { n: 12, arc: [BACK - 1.6, BACK - 0.06], weights: (k, P) => tailW(P, 'R'), tile: 0.5 }); }
      else if (sp.flashCoat) { const lap = 0.05; /* his skirt all but meets in front: the briefs are the flash's to show */ m.loft('outer', rr, { n: 18, arc: [FRONT + open + lap, FRONT + PI - 0.03], weights: (k, P, a) => coatOpenW(tailW(P, 'R'), P, a), tile: 0.5 }); m.loft('outer', rr, { n: 18, arc: [FRONT + PI + 0.03, FRONT + 2 * PI - open - lap], weights: (k, P, a) => coatOpenW(tailW(P, 'L'), P, a), tile: 0.5 }); }
      else { // the skirt on its chains: roots 6 cm above the hip joints and 3 cm out from the cloth (clear of the thighs' reach), joints down the cloth to the hem
        const lap = 0.15, aS = FRONT + open + lap, aE = FRONT + 2 * PI - open - lap, NC = SKIRT_CHAINS, NB = SKIRT_BONES;
        const yR = Math.min(waist - 0.02, yHip + 0.06), ringOf = (y) => rr.reduce((b, r) => (Math.abs(r.c[1] - y) < Math.abs(b.c[1] - y) ? r : b));
        const on = (r, a, out) => { const e = r.e ?? 2, mm = r.mod ? r.mod(a) : 1, sx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 2 / e), sz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 2 / e);
          return [r.c[0] + (r.ru * mm + out) * sx, r.c[1], r.c[2] + (r.rv * mm + out) * sz]; };
        const at = {};
        for (let i = 0; i < NC; i++) {
          const a = aS + ((aE - aS) * i) / (NC - 1);
          for (let j = 0; j <= NB; j++) { const y = yR + ((yb - yR) * j) / NB, p = on(ringOf(y), a, j ? 0.005 : 0.03); at['Skirt' + i + (j < NB ? '_' + j : '_end')] = [p[0], y, p[2]]; }
        }
        SKIRT_AT.set(sp.name, at);
        const skirtW = (P, a) => { // across between the two nearest chains by angle, down along the bone the vertex lies on
          let t = (((a - aS) % (2 * PI)) + 2 * PI) % (2 * PI); t = Math.min(NC - 1, Math.max(0, (t / (aE - aS)) * (NC - 1)));
          const i = Math.min(NC - 2, Math.floor(t)), u = t - i, v = Math.min(NB - 1e-4, ((yR - P[1]) / (yR - yb)) * NB);
          let down; // [bone index (-1: the hips), weight]
          if (v <= 0) { const h = ss(0, -0.5, v * 3); down = [[-1, 0.5 + 0.5 * h], [0, 0.5 - 0.5 * h]]; }
          else { const j = Math.floor(v), fr = v - j; down = fr >= 0.5 ? [[j, 1]] : [[j - 1, 0.5 - fr], [j, 0.5 + fr]]; }
          const w = [];
          for (const [c, k] of [[i, 1 - u], [i + 1, u]]) for (const [j, d] of down) if (k * d > 0) w.push([j < 0 ? BI.Hips : skirtBI('Skirt' + c + '_' + j), k * d]);
          return w;
        };
        m.loft('outer', rr, { n: 18, arc: [aS, FRONT + PI - 0.03], weights: (k, P, a) => skirtW(P, a), tile: 0.5 });
        m.loft('outer', rr, { n: 18, arc: [FRONT + PI + 0.03, aE], weights: (k, P, a) => skirtW(P, a), tile: 0.5 });
      }
    }
  }
  if (sp.armor) { // a chest plate and a back plate
    const rr = ys(yS + 0.02, ySh - 0.02).map((y) => ringAt(y, 1.06, 1.12, 0.02, torsoMod(y)));
    m.loft('metal', rr, { n: 20, arc: [FRONT - 1.25, FRONT + 1.25], weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
    m.loft('metal', rr, { n: 20, arc: [BACK - 1.1, BACK + 1.1], weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
  }
  if (sp.hood) { // a hood lying on the upper back
    const hc = [0, yN - 0.03, -prof(yN)[2] * bd - 0.04];
    m.ellipsoid('shirt', hc, 0.15 * bw, 0.07, 0.075, { weights: (k, P, a) => torsoW(P, a), steps: 7, n: 16, mod: (a) => 1 + 0.06 * Math.sin(a * 5) });
    for (const sx of [0.035, -0.035]) { const on = (y) => { const p = prof(y); return [sx, y, p[3] + p[2] * bd * 1.12 + 0.016]; }; const y0 = ySh + 0.0, y1 = ySh - 0.06, y2 = yC - 0.01; m.capsule('band', on(y0), on(y1), 0.0035, 0.0035, { weights: (t, P, a) => torsoW(P, a), n: 5, caps: 1 }); m.capsule('band', on(y1), on(y2), 0.0035, 0.0045, { weights: (t, P, a) => torsoW(P, a), n: 5, caps: 2 }); }
  }

  // ── neck ──
  // a column that leans forward going up, wider at its root (the trapezius), a slight flare for the sternomastoids and an Adam's apple;
  // a thick neck grows sideways more than forward. Its top stays inside the skull so turning the head never opens a gap.
  const hcN = hN.hc, hyN = hN.HY, yTop = hcN[1] - 0.12 * hyN, nd = NECKR * 0.9;
  m.lod = 0.75;
  // Carry the throat forward into the back of the jaw. The paired muscles
  // run from behind the ears to the notch between the collarbones.
  if (hero) {
    // A single continuous surface from the exposed chest to the nape
    // prevents a hard seam across the throat when the guard twists.
    const open = top === 'tank';
    const rings = ys(open ? shirtTop - .02 : yN - .02, yTop, .009).map(y => {
      const torso = ringAt(y, 1, 1, 0, a => torsoMod(y)(a) + clavicle(y, a));
      if (open && y < yN - .011) return torso;
      const u = ss(yN, yHd + .052, y);
      const root = ss(yN + .042, yN - .014, y);
      const tendon = .38 + .95*u;
      const neck = {
        c: [0, y, (-.19 + .29*u) * hyN], U: X, V: Z,
        ru: NECKR * (.92 + .53*root + .09*u), rv: nd * (.95 + .15*root + .23*u), e: 2,
        mod: a => {
          const t = Math.abs(wrapA(a - FRONT));
          return 1 + .076*gauss(t - tendon, .25) + .054*gauss(t, .34)*gauss(y - yHd + .019, .021);
        }
      };
      if (!open) return neck;
      const w = ss(yN - .011, yN + .034, y);
      for (const key of ['ru', 'rv', 'e']) neck[key] = lerp(torso[key], neck[key], w);
      neck.c[2] = lerp(torso.c[2], neck.c[2], w);
      const shape = neck.mod;
      neck.mod = a => lerp(torso.mod(a), shape(a), w);
      return neck;
    });
    m.loft('skin', rings, { n: 40, weights: (k, P, a) => P[1] < yN + .01 ? torsoW(P, a) : headW(P), tile: .3 });
  } else m.loft('skin', ys(yN - 0.02, yTop, 0.012).map((y) => { const u = ss(yN - 0.02, yTop, y); return { c: [0, y, lerp(-0.2, -0.13, u) * hyN], U: X, V: Z, ru: NECKR * (1 + 0.42 * ss(yN + 0.045, yN - 0.01, y)), rv: nd * (1 + 0.1 * ss(yN + 0.04, yN - 0.02, y)), e: 2.2,
    mod: (a) => 1 + 0.035 * (sp.adam === false ? 0 : 1) * gauss(wrapA(a - FRONT), 0.26) * gauss(y - (yN + 0.04), 0.018) + 0.05 * (gauss(wrapA(a - FRONT - 0.95), 0.35) + gauss(wrapA(a - FRONT + 0.95), 0.35)) * ss(yTop, yN, y) }; }), { n: 24, weights: (k, P) => (P[1] < yN + 0.01 ? torsoW(P, 0) : headW(P)), tile: 0.3 });
  m.lod = hero ? .82 : .5;

  // ── head: a sculpted face (sockets, eyes and lids, nose, lips and a mouth that opens, teeth, ears) on the head envelope ──
  const M = headOf(sp, world), { hc, R, RZ, HY } = M.H, headRing = M.H.ring, F = M.F;
  const skinJoints = hero ? Object.fromEntries(bonesOf(sp).map((name,i) => [name,i])) : BI;
  buildHead(m, M, skinJoints, { hero, mouthInset: hero ? .12 : 0, gazeLift: hero ? .002 : 0, hoops: sp.hoops, glowEyes: !!sp.glowEyes, piercings: sp.piercings, lipRing: sp.lipRing, cols: hero ? 66 : 48, rows: hero ? 54 : 40 });
  if (sp.shades && hero) {
    // Follow the swept lens with the rim. The bottom edge narrows
    // towards the cheek and the outside corners turn back to the ears.
    const p = add(M.surf(0,.052),[0,0,.009]);
    const rod = (mat,a,b,r,t=r) => m.capsule(mat,add(p,a),add(p,b),r,t,{bone:BI.Head,n:7,caps:1});
    rod('buckle',[-.014,.009,.001],[.014,.009,.001],.0026);
    rod('pad',[-.014,.001,0],[.014,.001,0],.0035);
    for (const s of [-1,1]) {
      const section = (radius,depth) => ({
        c:add(p,[s*.042,0,depth-.006]), U:X, V:[0,1,0], e:4,
        ru:.037*radius, rv:.020*radius,
        shape(q) {
          const v=(q[1]-p[1])/.020;
          const u=((q[0]-p[0])*s-.042)/.037;
          q[0]+=s*.004*u*v;
          q[1]+=.003*u;
          q[2]-=.010*u+.006*u*u+.002*v*v;
        }
      });
      m.loft('pad',[section(.89,-.004),section(1,-.002),section(1,.002),
        section(.96,.004),section(.85,.004),section(.84,-.004)],{bone:BI.Head,n:20});
      m.loft('shades',[section(.90,0),section(.88,.002),section(.68,.003),
        section(.36,.004),section(.001,.0043)],{bone:BI.Head,n:20});
      const hinge=[s*.079,.012,-.020];
      const ear=sub(add(hc,[s*R*1.045,.015,-.027]),p);
      rod('pad',hinge,ear,.005,.003);
      rod('pad',ear,add(ear,[-s*.003,-.015,-.016]),.003,.0025);
      rod('buckle',[s*.071,.012,-.011],[s*.081,.012,-.020],.0025);
    }
  } else if (sp.shades) { // pushed up on the forehead
    const P = M.surf(0, 0.4);
    m.ellipsoid('shades', add(P, [0, 0.004, 0.008 * HS]), 0.1 * HS, 0.02 * HS, 0.016 * HS, { bone: BI.Head, steps: 6, n: 16, e: 3, axis: norm([0, 1, -0.35]), U: X, V: norm([0, 0.35, 1]) });
  }
  if (sp.moustache) { // along the upper lip, riding on the lip and corner bones; a handlebar curls up at the ends
    for (const sd of [1, -1]) {
      const pts = [], rad = [];
      for (let i = 0; i <= 7; i++) {
        const u = i / 7, xn = sd * lerp(0.01, F.mw * 1.15, u), yn = F.tm + 0.085 - 0.03 * u * u + (sp.moustache === 'handlebar' ? 0.16 * ss(0.7, 1, u) : -0.06 * ss(0.75, 1, u));
        const P = M.surf(Math.max(-0.95, Math.min(0.95, xn)), yn);
        pts.push(add(P, [0, 0, (0.035 - 0.012 * u) * R])); rad.push((0.06 - 0.03 * u) * R * (sp.moustache === 'thick' ? 1.4 : sp.moustache === 'pencil' ? 0.38 : 1));
      }
      m.loft('hair', pts.map((p, i) => { const t = norm(sub(pts[Math.min(7, i + 1)], pts[Math.max(0, i - 1)])); const U = norm([t[1], -t[0], 0]); return { c: p, U, V: Z, ru: rad[i], rv: rad[i] * 0.55, mod: (a) => 1 + 0.12 * Math.sin(a * 5 + i) }; }),
        { n: 8, weights: (k) => { const u = k / 7; return [[BI.LipU, 0.6 * (1 - u)], [BI['Mouth' + (sd > 0 ? 'L' : 'R')], 0.6 * u], [BI.Head, 0.4]]; }, tile: 0.1 });
    }
  }
  if (sp.goatee) { const P = M.surf(0, -0.8); m.cone('hair', add(P, [0, 0.01, -0.012]), add(P, [0, -0.07 * HS, 0.01 * HS]), 0.034 * HS, { bone: BI.Jaw, n: 10, ratio: 0.6, bend: [0, 0, 0.01] }); }
  if (sp.beard) shellGrid(m, 'hair', M, -1, F.tm - 0.04, 1.7, 0.008, { jaw: BI.Jaw, head: BI.Head, rows: 10, cols: 30, rough: 0.12 });
  if (sp.mask) shellGrid(m, 'mask', M, -1, -0.04, 1.85, 0.006, { jaw: BI.Jaw, head: BI.Head, rows: 18, cols: 40, drape: true, folds: 0.02 });

  // hair and hats
  const hairW = (P) => { // the hair root moves with the head; long hair hands over to the spring bones below it
    const ya = B('HairA')[1], yb = B('HairB')[1];
    if (P[1] > ya) return [[BI.Head, 1]];
    const t = ss(ya, yb, P[1]);
    return [[BI.Head, (1 - t) * ss(ya - 0.12, ya, P[1])], [BI.HairA, (1 - t) * (1 - ss(ya - 0.12, ya, P[1])) + 0.001], [BI.HairB, t]];
  };
  const shell = (t0, t1, k, add, steps, o = {}) => { const r = []; for (let i = 0; i <= steps; i++) { const t = t0 + (t1 - t0) * (i / steps); const hr = headRing(Math.min(t, 0.999), k, add); if (o.mod) hr.mod = o.mod(t, i); if (t > 0) hr.c = [hr.c[0], hr.c[1] + ((k - 1) * HY + add) * t, hr.c[2]]; r.push(hr); } if (t1 >= 1) { const l = r[r.length - 1]; r.push({ ...l, c: [l.c[0], l.c[1] + add * 0.4, l.c[2]], ru: 0.0005, rv: 0.0005 }); } return r; };
  const tuft = (seed, amp) => (t, i) => (a) => 1 + amp * (noise1(a * 7 + seed, seed) - 0.5) * ss(-0.6, 0.6, t);
  const hairCut = sp.hair ?? 'crop';
  // the front of the crown shell sinks under the skin below the hairline, higher at the temples
  const hairline = (t, a) => { const f = Math.pow(Math.max(0, Math.sin(a)), 1.4), ax = Math.abs(Math.cos(a)); return 1 - 0.13 * f * ss(0.5 + 0.06 * gauss(ax - 0.42, 0.18), 0.36, t); };
  const hairEdge = (a) => hairlineEdge(a, sp.hairlineH ?? 0.56, sp.recede ?? 0.08);
  const scalp = (k = 1.06, add = 0.006, seed = 1) => hairCap(m, 'hair', M, hairEdge, { bone: BI.Head, lift: 0.006, rough: 0.05, cols: 26, rows: 9 });
  // swept clumps over the scalp break up the outline (a smooth shell reads as a helmet)
  const clumps = (rows, len, rad, sweep, seed) => {
    for (let r = 0; r < rows; r++) for (let i = 0, nI = 5 + r * 2; i < nI; i++) {
      const ph = 0.12 + (r / rows) * 1.35, th = -PI * 0.9 + 1.8 * PI * ((i + 0.5) / nI) + (noise1(i * 3 + r * 17, seed) - 0.5) * 0.3;
      const nrm = norm([Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)]);
      if (nrm[2] > 0.42 && nrm[1] < 0.84) continue; // keep the forehead clear
      const base = add(hc, [nrm[0] * R * 1.02, nrm[1] * HY * 1.02, nrm[2] * RZ * 1.02]);
      const tdir = norm(add(mul(nrm, 0.2), [nrm[0] * 0.3, -0.25 - 0.5 * sweep, -0.85 * sweep - 0.2]));
      const side = norm([tdir[1] * nrm[2] - tdir[2] * nrm[1], tdir[2] * nrm[0] - tdir[0] * nrm[2], tdir[0] * nrm[1] - tdir[1] * nrm[0]]);
      m.cone('hair', base, add(base, mul(tdir, len * (0.75 + 0.5 * noise1(i + r * 7, seed + 1)))), rad, { ratio: 0.42, U: side, V: nrm, bone: BI.Head, n: 7, rings: 4, bend: mul(nrm, -0.02) });
    }
  };
  // ── hair cards: ribbons of the alpha-tested strand texture (assets/textures/hair_card) grown along curves over the
  // scalp, lit with the outward normal of the hair mass (so they shade like hair, not flat planes), with real tangents for
  // the anisotropic highlight along the strands. Each style keeps a solid core under its cards so it reads at game distance.
  let rs = seedLen(sp) * 977 + 13;
  const rnd = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  const hcC = [0, hc[1] - 0.02 * HS, hc[2]];
  const ell = (p) => Math.hypot(p[0] / R, (p[1] - hc[1]) / HY, (p[2] - hc[2]) / RZ); // 1 on the skull ellipsoid
  /** a point on the scalp at ring height t and loft angle a (PI/2 the front), pushed out by o metres, and its outward direction */
  const scalpPt = (t, a, o = 0) => { const r = headRing(t); const cs = Math.cos(a), sn = Math.sin(a); const p = [r.ru * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / r.e), r.c[1], r.c[2] + r.rv * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / r.e)]; const n = norm(sub(p, hcC)); return [add(p, mul(n, o)), n]; };
  /** grow a curve from p along dir in seg steps of len/seg, bending by bend(i, p, d); kept off (head units) off the skull */
  const grow = (p, dir, len, seg, bend, off = 0) => { const pts = [p]; let d = norm(dir); for (let i = 0; i < seg; i++) { d = norm(bend(i, pts[pts.length - 1], d)); let q = add(pts[pts.length - 1], mul(d, len / seg)); if (off > 0) { const e = ell(q); if (e < 1 + off) q = add(q, mul(norm(sub(q, hcC)), (1 + off - e) * R)); } pts.push(q); } return pts; };
  /** q put back onto the scalp `o` metres out (the same height and angle around the head): lying cards follow the head */
  const onScalp = (q, o) => { const t = Math.max(-0.5, Math.min(0.995, (q[1] - hc[1]) / HY)), r = headRing(t); return scalpPt(t, Math.atan2((q[2] - r.c[2]) / r.rv, q[0] / r.ru), o)[0]; };
  /** grow a curve that lies on the scalp: each step along the (bent) direction, then back onto the scalp at o metres */
  const growS = (p, dir, len, seg, bend, o) => { const pts = [p]; let d = norm(dir); for (let i = 0; i < seg; i++) { d = norm(bend(i, pts[pts.length - 1], d)); const q = onScalp(add(pts[pts.length - 1], mul(d, len / seg)), o); d = norm(sub(q, pts[pts.length - 1])); pts.push(q); } return pts; };
  const crossv = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dotv = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // the cards' facing: per triangle, the sign of (face normal . its vertices' normals), summed over every card (checked below)
  const facing = { out: 0, in: 0 };
  /** one card along pts: width w0 at the root to w1 at the tip; twist 0 lies flat on the mass, PI/2 stands; o.outAt(i, p) is
      the outward direction of the mass there (the skull's by default), o.mat the material */
  const card = (pts, w0, w1, twist, weights, o = {}) => {
    const verts = [], tris = [], K = pts.length, u0 = o.u0 ?? rnd() * 0.6, uw = o.uw ?? 0.4, mat = o.mat ?? 'hairCard';
    for (let i = 0; i < K; i++) {
      const sv = i / (K - 1), tg = norm(sub(pts[Math.min(K - 1, i + 1)], pts[Math.max(0, i - 1)])), out = o.outAt ? o.outAt(i, pts[i]) : norm(sub(pts[i], hcC));
      const side0 = norm(crossv(tg, out)), up0 = norm(crossv(side0, tg));
      const side = add(mul(side0, Math.cos(twist)), mul(up0, Math.sin(twist))), w = lerp(w0, w1, Math.pow(sv, 0.8)) * 0.5;
      const n = norm(add(out, mul(tg, -0.15)));
      const tn = norm(sub(side, mul(n, dotv(side, n))));
      for (const k of [-1, 1]) verts.push({ p: add(pts[i], mul(side, k * w)), n, t: [...tn, 1], uv: [u0 + (k > 0 ? uw : 0), sv], w: weights(sv, pts[i]), tag: 'hair' });
      if (i) { const a = (i - 1) * 2, b = i * 2; tris.push([a, b + 1, b], [a, a + 1, b + 1]); }
    }
    // wound so the front face looks the way the normals point (out of the hair mass). A card wound the other way is a back
    // face from outside: double-sided shading turns its normal inward and the rim and key lights light the hair pale. Which
    // winding that is depends on the card's twist (a lying card and a standing tuft face different ways), so it is chosen
    // per card from the sum over its triangles. BRAWLER_CARD_WINDING=inward keeps the opposite choice: the facing check
    // below must stop it (its control).
    const fd = ([a, b, c]) => dotv(crossv(sub(verts[b].p, verts[a].p), sub(verts[c].p, verts[a].p)), add(add(verts[a].n, verts[b].n), verts[c].n));
    if ((tris.reduce((q, t) => q + fd(t), 0) < 0) !== CARD_INWARD) for (const t of tris) [t[1], t[2]] = [t[2], t[1]];
    for (const t of tris) { const d = fd(t); if (d > 0) facing.out++; else if (d < 0) facing.in++; }
    m.raw(mat, verts, tris);
  };
  const onHead = () => [[BI.Head, 1]];
  const slick = () => hairCap(m, 'hair', M, hairEdge, { bone: BI.Head, lift: 0.0022, cols: 26, rows: 9 });
  if (hairCut === 'spiky') { scalp(1.05, 0.004, seedLen(sp)); clumps(3, 0.085 * HS, 0.03 * HS, 0.6, seedLen(sp)); }
  if (hairCut === 'crop' || hairCut === 'long') {
    scalp(1.04, 0.003, seedLen(sp));
    // short hair combed back: layered lying cards over the crown and the back (none low on the sides: the shell carries those)
    if (hero) {
      // A lifted forelock sweeps across the crown above close-cut sides.
      for (let j=-3;j<=3;j++) {
        const p=add(hc,[R*j*.215,HY*(.72-.026*Math.abs(j)),RZ*.507]);
        m.cone('hair',p,add(p,[.034,.061-.006*Math.abs(j),-.055]),
          .033,{bone:BI.Head,n:10,bend:[.007,-.024,-.049],pow:.58});
      }
    }
    const n = hairCut === 'crop' ? 120 : 90;
    for (let i = 0; i < n; i++) {
      const t = lerp(0.38, 0.97, Math.pow(rnd(), 0.8)), a = PI / 2 + (rnd() * 2 - 1) * PI * 0.97;
      if (t < hairEdge(((a % (2 * PI)) + 2 * PI) % (2 * PI)) + 0.08) continue; // none below the hairline
      const [p, nn] = scalpPt(t, a, 0.004 + 0.004 * rnd());
      const back = [0, hairCut === 'long' ? -0.35 : -0.15, -1];
      const dir = add(sub(back, mul(nn, dotv(back, nn))), [(rnd() - 0.5) * 0.25, 0, 0]);
      const len = (hairCut === 'crop' ? 0.04 + 0.03 * rnd() : 0.07 + 0.05 * rnd()) * HS;
      const pts = growS(p, dir, len, 4, (k, q, d) => d, 0.004 + 0.005 * rnd());
      card(pts, (hairCut === 'crop' ? 0.034 : 0.044) * HS, 0.014 * HS, 0, onHead);
    }
  }
  if (hairCut === 'long') { // a fall of hair down the back to the shoulder blades: a solid core and long cards over it
    const ya = hc[1] + 0.02, yb = yC + 0.06;
    const rr = ys(yb, ya, 0.03).reverse().map((y, i) => {
      const t = ss(ya, yb, y), hr = headRing(Math.max(-0.75, (y - hc[1]) / HY), 1.06, 0.006);
      hr.c = [0, y, hc[2] - 0.035 - 0.05 * t]; hr.ru = Math.max(hr.ru, R * (0.93 + 0.23 * t)); hr.rv = Math.max(hr.rv * 0.9, RZ * 0.68);
      hr.mod = (a) => 1 + 0.07 * Math.sin(a * 11 + i * 0.3) * t; return hr;
    });
    m.loft('hair', rr, { n: 26, arc: [BACK - 1.55, BACK + 1.55], weights: (k, P) => hairW(P), tile: 0.3 });
    for (let i = 0; i < 80; i++) {
      const a = BACK + (rnd() * 2 - 1) * 1.45, [p] = scalpPt(lerp(0.35, 0.75, rnd()), a, 0.012);
      const out = norm([Math.cos(a), 0, Math.sin(a)]);
      const pts = grow(p, [out[0] * 0.25, -1, out[2] * 0.25 - 0.15], (0.3 + 0.08 * rnd()) * HL, 8, (k, q, d) => add(d, [out[0] * 0.03, 0, out[2] * 0.06 - 0.02]));
      card(pts, 0.05 * HS, 0.025 * HS, 0, (sv, q) => hairW(q), { outAt: (k, q) => norm(add([q[0], 0, q[2] - hc[2]], [0, 0, -0.02])) });
    }
  }
  if (hairCut === 'mohawk') { // shaved sides; a crest of tall stiff tufts along the midline over thin cores, tips raked back
    const mid = (ang, k) => {
      // Sample the surface first. Shrinking the latitude before looking up
      // the radius leaves a gap where the crest crosses the crown.
      const t = Math.max(-.5, Math.cos(ang)), r = headRing(hero ? t : t*k);
      const y = hero ? lerp(hc[1],r.c[1],k) : r.c[1];
      return [0,y,r.c[2]+Math.sign(Math.sin(ang))*r.rv*k];
    };
    if (hero) {
      // Jet's crest sweeps back from a high forelock to a close nape.
      // Keep the fine strands on the same curved spine as each solid lock,
      // including the spring weights so they don't separate during a punch.
      for (let i=0;i<21;i++) {
        const u=i/20, a=.61-2.32*u, p=mid(a,.965);
        const d=norm([0,C(a)*.77+.38,S(a)*.72+.07]);
        const h=(.113+.052*S(PI*(u+.09))-.052*u+.012*S(i*2.35))*HS;
        const bend=[.009*S(i*1.37),-.012,-.065+.042*u];
        const sway=.38*ss(.36,.94,u);
        const weights=t=>[[BI.Head,1-sway*t],[BI.HairA,sway*t]];
        m.cone('hair',p,add(p,mul(d,h)),.032*HS,{n:8,rings:5,ratio:.91,pow:.61,
          bend,weights:k=>weights(Math.max(0,(k-2)/5))});
        for (const side of [-1,1]) for (let j=0;j<2;j++) {
          const length=.99+.085*rnd(), spread=.017+.012*rnd();
          const pts=Array.from({length:6},(_,k)=>{
            const t=k/5, v=t*length;
            const q=add(p,add(mul(d,h*v),mul(bend,v*v)));
            q[0]+=side*spread*(1-.63*t*t);
            q[2]+=(j-.5)*.014;
            return q;
          });
          card(pts,.032*HS,.003*HS,(rnd()-.5)*.4,weights,
            {outAt:()=>norm([side,.38*d[1],.38*d[2]])});
        }
      }
    } else {
      for (let i = 0; i < 7; i++) {
        const u = i / 6, ang = lerp(0.55, -1.75, u), dir = norm([0, Math.cos(ang) * 0.9 + 0.1, Math.sin(ang) + 0.15]);
        const base = mid(ang, 0.94);
        const h = (0.1 + 0.05 * Math.sin(u * PI)) * HS * 1.15 * (sp.mohawk ?? 1);
        m.cone('hair', base, add(base, mul(dir, h)), 0.026 * HS, { ratio: 0.4, U: [0, -dir[2], dir[1]], V: X, weights: () => (u > 0.6 ? [[BI.Head, 0.6], [BI.HairA, 0.4]] : [[BI.Head, 1]]), n: 8, bend: [0, -0.01, -0.035] });
      }
      for (let i = 0; i < 80; i++) {
        const u = i / 79, ang = lerp(0.62, -1.7, u), base = add(mid(ang, 0.985), [(rnd() - 0.5) * 0.022 * HS, 0, 0]);
        const h = (0.11 + 0.07 * Math.sin(u * PI) + 0.03 * rnd()) * HS * 1.15 * (sp.mohawk ?? 1), nn = norm(sub(base, hcC));
        const dir = add(nn, [(rnd() - 0.5) * .25, 0.25, -0.15]);
        const pts = grow(base, dir, h, 5, (k, q, d) => add(d, [0, -0.02 * k, -0.07 * k]));
        const w = u > 0.55 ? [[BI.Head, 0.6], [BI.HairA, 0.4]] : [[BI.Head, 1]], tw = rnd() * PI;
        card(pts, 0.03 * HS, 0.004 * HS, PI / 2 + (rnd() - 0.5) * 0.4, () => w); card(pts, 0.022 * HS, 0.004 * HS, tw, () => w);
      }
    }
  }
  if (hairCut === 'ponytail') { // swept back over the scalp to a tie at the crown, the tail on its spring bones
    hairCap(m,'hair',M,hairEdge,{bone:BI.Head,lift:.0035,cols:36,rows:12});
    if (hero) {
      // Lay the fringe over the wrap, then turn it back toward the ear.
      // Follow the skull in angle and height so the locks hold in profile.
      const lock = (side, start, sweep, end, width, offset) => {
        const points = [], rings = [];
        for (let i=0;i<=12;i++) {
          const u=i/12, a=PI/2+side*(start+sweep*Math.sin(u*1.55));
          const y=.87-(.87-end)*u**1.26;
          const [center,normal]=scalpPt(y,a,-.005+.011*ss(0,.3,u)+offset+.006*gauss(y-.53,.165));
          const w=width*(.62+.42*Math.sin(PI*u))*(1-.95*ss(.48,1,u));
          rings.push({c:center,V:normal,ru:w,rv:.61*w});
          points.push(add(center,mul(normal,w*.44)));
        }
        for (let i=0;i<rings.length;i++) {
          const tangent=sub(rings[Math.min(i+1,12)].c,rings[Math.max(0,i-1)].c);
          rings[i].U=norm(cross(rings[i].V,tangent));
        }
        m.loft('hair',rings,{bone:BI.Head,n:8,tile:.18});
        card(points,width*1.8,.001,0,onHead);
      };
      lock(1,-.30,1.26,-.12,.016,.001);
      lock(1,-.43,1.22,.075,.006,.003);
      lock(1,.19,.98,-.41,.012,0);
      lock(-1,.47,.56,-.34,.013,.001);
      lock(-1,.35,.47,-.075,.005,.002);
      lock(-1,.47,.81,-.07,.009,0);
    }
    const tie = add(hc, [0, HY * 0.5, -RZ * .98]);
    m.capsule('band', add(tie, [0, 0.008, 0.012]), add(tie, [0, -0.006, -0.01]), 0.02 * HS, 0.02 * HS, { bone: BI.Head, n: 12, caps: 2 });
    // Sweep from the front of the wrap to the tie. A family of arcs
    // follows the skull over the crown, with the outer locks lying lower.
    // Narrow strands disappear into the wrap at both ends.
    for (let j=-15;j<=15;j++) {
      const lane=(j+.28*rnd())/16, side=Math.sign(lane);
      const spread=Math.abs(lane), high=.998-.438*spread**1.8;
      const lift=.005+.002*rnd()+.0015*Math.cos(lane*19);
      const pts=[];
      for (let i=0;i<=12;i++) {
        const u=i/12, t=PI*u;
        const y=lerp(.61,.51,u)+(high-.56)*Math.sin(t);
        const across=lane*(1.09+.61*Math.sin(t))+.09*Math.sin(t*2);
        const a=Math.atan2(Math.cos(t),across);
        const height=lift*Math.sin(t)**.7-.0015+.002*side*Math.sin(t*3);
        pts.push(scalpPt(Math.min(.999,y),a,height)[0]);
      }
      if ([-14,-11,-9,-5,-2,2,6,9,13].includes(j)) {
        const rings=pts.map((p,i)=>{
          const u=i/12, taper=Math.sin(PI*u)*(1+.14*Math.sin(j+u*6));
          const tangent=norm(sub(pts[Math.min(i+1,12)],pts[Math.max(i-1,0)]));
          const U=norm(crossv(tangent,sub(p,hcC))), V=norm(crossv(U,tangent));
          return {c:add(p,mul(V,-.0045)),U,V,ru:.002+.011*taper,rv:.0015+.0035*taper};
        });
        m.loft('hair',rings,{n:6,bone:BI.Head,tile:.16});
      }
      card(pts,.008,.004,.16*Math.sin(j),onHead,{uw:.24});
    }
    // Shorter locks run up from the nape and duck under the headband.
    for (const side of [-1,1]) for (let j=0;j<16;j++) {
      const a=PI/2+side*(1.16+.124*j);
      const start=hairEdge((a+2*PI)%(2*PI))+.12;
      const pts=Array.from({length:7},(_,i)=>{
        const u=i/6;
        return scalpPt(lerp(start,.525,u),a+side*.23*u,
          .005*Math.sin(PI*u)-.0015)[0];
      });
      card(pts,.001,.012,side*.1,onHead,{uw:.31});
    }
    const tw = (sv) => (sv < 0.4 ? [[BI.Head, 1 - sv / 0.4], [BI.HairA, sv / 0.4]] : [[BI.HairA, 1 - (sv - 0.4) / 0.6], [BI.HairB, (sv - 0.4) / 0.6]]);
    // The opaque core and fine strands follow one spring-weighted curve.
    // Lift at the tie, then turn down and sweep forward through the tips.
    const tail = (t,a,r) => {
      const fan = Math.sin(PI*t*.9);
      return add(tie,[Math.cos(a)*r*(.29+fan)+.011*Math.sin(6*t),
        -.285*t+.034*Math.sin(t*PI*1.42)+Math.sin(a)*r*.5*(1-t)*ss(0,.23,t),
        -.006-.103*Math.sin(2.61*t)-.024*t+Math.sin(a)*r*fan]);
    };
    const core = Array.from({length:15},(_,i)=>{
      const t = i/14, w = (.019+.024*Math.sin(PI*t))*(1-.86*ss(.57,1,t));
      return {c:tail(t,0,0),U:X,V:norm([0,-.28*Math.cos(2.61*t),.285-.152*Math.cos(4.46*t)]),
        ru:w, rv:.83*w, mod:a=>1+.095*Math.sin(6*a+3*t)};
    });
    m.loft('hair',core,{n:12,weights:i=>tw(i/14),tile:.19});
    for (let i = 0; i < 44; i++) {
      const ang = rnd()*PI*2, radius = .022+.019*rnd(), reach = .79+.32*rnd();
      const locks = Array.from({length:11},(_,k)=>tail(k/10*reach,ang+.036*k,radius));
      card(locks,.029*HS,.0018*HS,.35*Math.sin(ang),t=>tw(Math.min(1,t*reach)),{
        outAt:i=>[Math.cos(ang+.036*i),0,Math.sin(ang+.036*i)]
      });
    }
  }
  if (hairCut === 'bun') { // pulled tight up the head to a bun on the crown, wisps left at the nape
    slick();
    const bun = add(hc, [0, HY * 1.02, -RZ * 0.42]);
    m.ellipsoid('hair', bun, 0.058 * HS, 0.05 * HS, 0.058 * HS, { bone: BI.Head, steps: hero ? 12 : 7, n: hero ? 24 : 18, e: 2.1, tile: 0.2, mod: (a) => 1 + 0.05 * Math.sin(a * 5) });
    for (let i = 0; i < 110; i++) { // strands drawn up over the scalp to the bun
      const t = lerp(0.3, 0.98, Math.pow(rnd(), 0.7)), a = PI / 2 + (rnd() * 2 - 1) * PI * 0.97, [p] = scalpPt(t, a, 0.0012 + 0.003 * rnd());
      if (t < hairEdge(((a % (2 * PI)) + 2 * PI) % (2 * PI)) + 0.06) continue;
      const to = sub(bun, p), L0 = Math.hypot(...to);
      if (L0 < 0.05) continue;
      const pts = growS(p, to, (L0 - 0.03) * 0.98, 6, (k, q, d) => add(d, mul(norm(sub(bun, q)), 0.35)), 0.002 + 0.003 * rnd());
      card(pts, 0.038 * HS, 0.03 * HS, 0, onHead);
    }
    for (let i = 0; i < 60; i++) { // wound round the bun
      const a0 = rnd() * PI * 2, y0 = (rnd() - 0.5) * 0.06 * HS, rr2 = Math.sqrt(Math.max(0.05, 1 - (y0 / (0.05 * HS)) ** 2)) * 0.06 * HS, pts = [];
      for (let k = 0; k <= 7; k++) { const an = a0 + k * 0.38; pts.push(add(bun, [Math.cos(an) * rr2, y0 + k * 0.0015, Math.sin(an) * rr2])); }
      card(pts, 0.022 * HS, 0.012 * HS, 0, onHead, { outAt: (k, q) => norm(sub(q, bun)) });
    }
    for (let i = 0; i < 26; i++) { // wisps at the nape
      const a = BACK + (rnd() * 2 - 1) * 1.0, [p, nn] = scalpPt(lerp(-0.42, -0.25, rnd()), a, 0.004);
      const pts = growS(p, sub([0, -1, -0.1], mul(nn, dotv([0, -1, -0.1], nn))), (0.03 + 0.03 * rnd()) * HS, 3, (k, q, d) => d, 0.004);
      card(pts, 0.012 * HS, 0.004 * HS, 0, onHead);
    }
  }
  if (hairCut === 'pompadour') {
    // a 1950s pompadour (research in findings/brawler.md B-PT11) as one combed surface (pompadour.mjs), not a stack of lofts
    // and cards: a roll standing off the forehead and leaning past the brow, lying back over the crown, the sides slick and
    // flat, the hairline ending in strands (alpha). The furrows and strands run along its comb lines, and the tangent runs
    // across them, so the pomade's highlight lies across the comb lines as on real slicked hair.
    const NU = 42, NV = 32, HK = HS * 1.05, P = [], out = (s, u, lift = 0) => {
      const d = pompDir(s, u), [t, a] = pompTA(d), [q, nn] = scalpPt(Math.max(-0.95, Math.min(0.995, t)), a, 0);
      const e = pompEdge(a), rise = ss(e, e + 0.1, t); // sinks under the skin past the hairline
      return add(q, mul(nn, (0.0025 + pompHeight(s, u) * HK) * rise - 0.012 * ss(e, e - 0.1, t) + lift));
    };
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) P.push(out(j / NV * 2 - 1, i / NU));
    const at = (i, j) => P[Math.min(NU, Math.max(0, i)) * (NV + 1) + Math.min(NV, Math.max(0, j))];
    const verts = [], tris = [];
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
      const du = sub(at(i + 1, j), at(i - 1, j)), ds = sub(at(i, j + 1), at(i, j - 1));
      let n = norm(crossv(ds, du)); if (dotv(n, sub(at(i, j), hcC)) < 0) n = mul(n, -1);
      const tn = norm(sub(ds, mul(n, dotv(ds, n))));
      verts.push({ p: at(i, j), n, t: [...tn, 1], uv: [j / NV, i / NU], w: [[BI.Head, 1]], tag: 'hair' });
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1, fn = crossv(sub(P[b], P[a]), sub(P[c], P[a]));
      if (dotv(fn, verts[a].n) > 0) tris.push([a, b, c], [b, d, c]); else tris.push([a, c, b], [b, c, d]);
    }
    m.raw('pomadeShell', verts, tris);
    const pc = { mat: 'pomadeCard' };
    // the duck tail: the two sides meet in a seam down the back of the head, tips pointing down and in
    for (let i = 0; i < 110; i++) {
      const sd = i & 1 ? 1 : -1, t = lerp(-0.42, 0.3, rnd()), [p, nn] = scalpPt(t, BACK + sd * lerp(0.15, 0.95, rnd()), 0.012);
      const dir = sub([-sd * 0.85, -0.45, -0.25], mul(nn, dotv([-sd * 0.85, -0.45, -0.25], nn)));
      const pts = growS(p, dir, (0.07 + 0.04 * rnd()) * HS, 5, (k, q, d) => d, 0.013 + 0.003 * rnd());
      card(pts, 0.035 * HS, 0.012 * HS, 0, onHead, pc);
    }
    // the front curl: a few strands slipping off the front of the roll and curling down over the forehead
    for (let i = 0; i < 6; i++) {
      const s = 0.1 + (rnd() - 0.5) * 0.1, u0 = lerp(0.03, 0.05, rnd()), steps = 7, rad = (0.008 + 0.004 * rnd()) * HS;
      const p0 = out(s, u0, -0.002), o0 = norm(sub(p0, hcC));
      const pts = []; for (let k = 0; k <= steps; k++) { const a = (k / steps) * PI * 1.15; pts.push(add(p0, [0.004 * k * (s > 0.08 ? 1 : -1), rad * (Math.cos(a) - 1) * 1.3, rad * Math.sin(a) * 0.9 + 0.003])); }
      card(pts, 0.022 * HS, 0.007 * HS, 0, onHead, { ...pc, outAt: (k) => norm(add(o0, [0, -0.3 * k / steps, 0.6 * k / steps])) });
    }
  }
  if (facing.out + facing.in > 0) {
    // most card triangles must face the way their normals point (standing cards sit edge on to the normal, so not all)
    console.log(`${sp.name}: hair cards face out ${facing.out}, in ${facing.in}`);
    if (facing.out <= 4 * facing.in) throw new Error(`${sp.name}: hair cards wound inward (${facing.out} triangles face out, ${facing.in} in): double-sided shading would light them from inside`);
  }
  if (hairCut === 'beanie') {
    m.loft('hat', shell(0.34, 1.0, 1.04, 0.007, 12, { mod: (t) => (a) => 1 + 0.012 * Math.sin(a * 24) }), { n: 40, bone: BI.Head, tile: 0.25 });
    m.loft('hat', [headRing(0.28, 1.03, 0.005), headRing(0.31, 1.05, 0.01), headRing(0.46, 1.05, 0.01), headRing(0.5, 1.04, 0.006)], { n: 40, bone: BI.Head, tile: 0.25 });
  }
  if (hairCut === 'cap' || hairCut === 'capback') {
    scalp(1.05, 0.004, 5);
    m.loft('hat', shell(0.34, 1.0, 1.035, 0.006, 11), { n: 36, bone: BI.Head, tile: 0.25 });
    const fwd = hairCut === 'cap' ? 1 : -1, y = hc[1] + HY * 0.38;
    m.ellipsoid('hat', [0, y, hc[2] + fwd * RZ * 1.2], 0.085 * HS, 0.007, 0.08 * HS, { bone: BI.Head, steps: 4, n: 18, e: 2.4 });
  }
  if (hairCut === 'foamcap') { // a foam-front cap pushed back on a mullet: the foam front stands tall with the letters on it
    scalp(1.05, 0.004, 5);
    const t0 = 0.44, steps = 12, front = { mod: (t) => (a) => 1 + 0.07 * gauss(wrapA(a - FRONT), 0.55) * ss(0.32, 0.7, t) };
    // u once round the head (the front at 0.5, decreasing with the loft angle so the words read left to right from
    // outside), v from the top of the crown (0) down to the band (1): the layout cap_logo is drawn for
    m.loft('capLogo', shell(t0, 1.0, 1.035, 0.006, steps, front), { n: 48, bone: BI.Head, uvFn: (p, k, j, n, a) => [0.75 - a / (PI * 2), 0.55 - (0.32 + ((p[1] - hc[1]) / HY - t0) * (0.68 / (1 - t0)) - 0.57) * 0.9] }); // the crown's height, top to band, is the logo's layout
    // the brim stands at the top of the forehead and tips up, so both eyes show from the street camera, which looks down on him
    const y = hc[1] + HY * 0.45;
    m.ellipsoid('capLogo', [0, y + 0.006 * HS, hc[2] + RZ * 1.2], 0.088 * HS, 0.007, 0.08 * HS, { bone: BI.Head, steps: 4, n: 18, e: 2.4, axis: norm([0, 1, -0.2]), U: X, V: norm([0, 0.2, 1]), uvFn: (p) => [0.02 + 0.3 * (p[0] + 0.12), 0.3 + 0.3 * (p[2] - hc[2])] });
    // the mullet: business under the cap, a fall to the collar at the back over a solid core
    const ya = hc[1] - 0.01, yb = yN + 0.035;
    const rr = ys(yb, ya, 0.025).reverse().map((yy, i) => {
      const tt = ss(ya, yb, yy), hr = headRing(Math.max(-0.75, (yy - hc[1]) / HY), 1.06, 0.006);
      hr.c = [0, yy, hc[2] - 0.03 - 0.035 * tt]; hr.ru = Math.max(hr.ru, R * (0.9 + 0.12 * tt)); hr.rv = Math.max(hr.rv * 0.9, RZ * 0.66);
      hr.mod = (a) => 1 + 0.08 * Math.sin(a * 9 + i * 0.4) * tt; return hr;
    });
    m.loft('hair', rr, { n: 22, arc: [BACK - 1.35, BACK + 1.35], weights: (k, P) => hairW(P), tile: 0.3 });
    for (let i = 0; i < 70; i++) {
      const a = BACK + (rnd() * 2 - 1) * 1.25, [p] = scalpPt(lerp(0.05, 0.3, rnd()), a, 0.012);
      const out = norm([Math.cos(a), 0, Math.sin(a)]);
      const pts = grow(p, [out[0] * 0.2, -1, out[2] * 0.3 - 0.1], (0.15 + 0.05 * rnd()) * HL, 6, (k, q, d) => add(d, [out[0] * 0.03, 0, out[2] * 0.07 - 0.01]));
      card(pts, 0.05 * HS, 0.03 * HS, 0, (sv, q) => hairW(q), { outAt: (k, q) => norm(add([q[0], 0, q[2] - hc[2]], [0, 0, -0.02])) });
    }
    // these cards come after the facing check above: the same rule, here
    console.log(`${sp.name}: hair cards face out ${facing.out}, in ${facing.in}`);
    if (facing.out <= 4 * facing.in) throw new Error(`${sp.name}: hair cards wound inward (${facing.out} triangles face out, ${facing.in} in)`);
  }
  if (hairCut === 'fedora') { // a sweat-stained fedora; under it a bald pate and a thin slicked fringe of hair at the sides
    m.loft('hair', shell(-0.45, 0.3, 1.02, 0.002, 8, { mod: tuft(4, 0.04) }), { n: 22, arc: [BACK - 1.6, BACK + 1.6], bone: BI.Head, tile: 0.25 });
    const tb = 0.4, rb = headRing(tb), y0 = hc[1] + HY * tb, cz = rb.c[2], R0 = rb.ru, Z0 = rb.rv, pinch = (a) => 1 - 0.1 * Math.pow(Math.max(0, Math.sin(a)), 4);
    m.loft('hat', [[0, 0.002, 0.002], [0, 1.05, 1.05], [0.08, 1.04, 1.04], [0.14, 0.98, 0.99], [0.16, 0.8, 0.82], [0.165, 0.002, 0.002]].map(([dy, k, kk], i) => ({ c: [0, y0 + dy * HS, cz], U: X, V: Z, ru: R0 * k, rv: Z0 * kk, e: 2.3, mod: i >= 3 ? pinch : null })), { n: 32, bone: BI.Head, tile: 0.3 });
    m.loft('band', [{ c: [0, y0 + 0.012 * HS, cz], U: X, V: Z, ru: R0 * 1.06, rv: Z0 * 1.06 }, { c: [0, y0 + 0.036 * HS, cz], U: X, V: Z, ru: R0 * 1.055, rv: Z0 * 1.055 }], { n: 32, bone: BI.Head, tile: 0.3 });
    m.ellipsoid('hat', [0, y0 + 0.004, cz], R0 * 1.55, 0.008, Z0 * 1.42, { bone: BI.Head, steps: 4, n: 28, e: 2.2, mod: (a) => 1 + 0.06 * Math.sin(a) });
  }
  if (hairCut === 'tophat') {
    scalp(1.05, 0.004, 7);
    const tb = 0.42, rb = headRing(tb), y0 = hc[1] + HY * tb, cz = rb.c[2], R0 = rb.ru, Z0 = rb.rv;
    m.loft('hat', [[0, 0.002, 0.002], [0, 1.04, 1.04], [0.02, 1.04, 1.04], [0.24, 0.99, 0.99], [0.27, 1.04, 1.04], [0.275, 0.94, 0.94], [0.276, 0.002, 0.002]].map(([dy, k, kk]) => ({ c: [0, y0 + dy * HS, cz], U: X, V: Z, ru: R0 * k, rv: Z0 * kk, e: 2.2 })), { n: 32, bone: BI.Head, tile: 0.3 });
    m.loft('band', [{ c: [0, y0 + 0.025 * HS, cz], U: X, V: Z, ru: R0 * 1.05, rv: Z0 * 1.05 }, { c: [0, y0 + 0.06 * HS, cz], U: X, V: Z, ru: R0 * 1.045, rv: Z0 * 1.045 }], { n: 32, bone: BI.Head, tile: 0.3 });
    m.ellipsoid('hat', [0, y0 + 0.004, cz], R0 * 1.55, 0.008, Z0 * 1.42, { bone: BI.Head, steps: 4, n: 28, e: 2.2 });
  }
  if (hairCut === 'hardhat' || hairCut === 'helmet') {
    if (hairCut === 'hardhat') scalp(1.04, 0.003, 9);
    const hmod = { mod: (t) => (a) => 1 + 0.035 * gauss(wrapA(a - FRONT), 0.18) * ss(0.2, 0.7, t) };
    if (hairCut === 'hardhat') m.loft('helmet', shell(0.28, 1.0, 1.1, 0.012, 11, hmod), { n: 36, bone: BI.Head, tile: 0.3 });
    else { // an open-faced riot helmet: the crown, then sides and back that leave the face clear
      m.loft('helmet', shell(0.42, 1.0, 1.1, 0.012, 9, hmod), { n: 36, bone: BI.Head, tile: 0.3 });
      m.loft('helmet', shell(-0.42, 0.44, 1.1, 0.012, 7), { n: 26, arc: [FRONT + 1.02, FRONT - 1.02 + PI * 2], bone: BI.Head, tile: 0.3 });
    }
    if (hairCut === 'hardhat') m.ellipsoid('helmet', [0, hc[1] + HY * 0.3, hc[2] + 0.005], R * 1.34, 0.008, RZ * 1.3, { bone: BI.Head, steps: 4, n: 28, e: 2.3, mod: (a) => 1 + 0.25 * Math.pow(Math.max(0, Math.sin(a)), 3) });
    if (hairCut === 'helmet') { // a visor bar and cheek guards
      m.loft('helmet', [headRing(0.4, 1.1, 0.012), headRing(0.44, 1.14, 0.02), headRing(0.52, 1.14, 0.02), headRing(0.56, 1.1, 0.012)], { n: 24, arc: [FRONT - 1.05, FRONT + 1.05], bone: BI.Head, tile: 0.3 });
      m.loft('glow', [headRing(0.46, 1.146, 0.021), headRing(0.5, 1.146, 0.021)], { n: 24, arc: [FRONT - 0.8, FRONT + 0.8], bone: BI.Head, tile: 0.3 });
      for (const sd of [1, -1]) m.ellipsoid('helmet', [sd * R * 1.04, hc[1] - 0.05 * HS, hc[2] - 0.015], 0.025 * HS, 0.06 * HS, 0.06 * HS, { bone: BI.Head, steps: 5, n: 12 });
    }
  }
  if (hero && sp.headband) {
    // Folded bands sit below the hairline, rolling under at both edges.
    const wrap = sp.name === 'mika' ? [[-.015,.002],[-.013,.006],[-.008,.008],[.003,.006],[.008,.009],[.013,.006],[.015,.002]] : [[-.019,.002],[-.016,.010],[-.008,.013],[.003,.011],[.008,.014],[.019,.010],[.022,.002]];
    m.loft('band',wrap.map(([h,d])=>({...headRing(.527+h/HY,1.02,d),
      dy:a=>.006*Math.cos(a)-.009*Math.cos(a*2)+.002*Math.sin(4*a)
    })),{n:38,bone:BI.Head,tile:.24});
  }
  if (hairCut === 'ponytail' && sp.headband) {
    // Folded fabric tied below the ponytail. Keep the knot fixed and
    // let the ends trail along the existing hair spring.
    const knot=add(hc,[0,HY*.46,-RZ*1.01]);
    m.ellipsoid('band',knot,.023,.015,.018,{bone:BI.Head,n:10,steps:5});
    for (const side of [-1,1]) {
      const rings=Array.from({length:10},(_,i)=>{
        const u=i/9, turn=side*(.14+.8*Math.sin(PI*u));
        const c=add(knot,[side*(.012+.047*u+.009*Math.sin(PI*u)),
          -(side>0?.128:.095)*u,-.014-.038*u-.016*Math.sin(PI*u*1.6)]);
        const U=[Math.cos(turn),0,Math.sin(turn)];
        const V=[-Math.sin(turn),0,Math.cos(turn)];
        return {c,U,V,ru:.009+.005*Math.sin(PI*u),rv:.002,e:3,
          shape:(p,a)=>{
            const fold=.0025*Math.cos(a*2);
            p[0]+=V[0]*fold; p[2]+=V[2]*fold;
            p[1]+=side*.009*u**5*Math.cos(a);
          }};
      });
      m.loft('band',rings,{n:8,tile:.13,weights:i=>[[BI.Head,1-i/12],[BI.HairA,i/12]]});
    }
  } else if (sp.headband) { const a = add(hc, [0, HY * 0.66, -RZ * 0.95]); m.capsule('band', a, add(a, [0.03, -0.14, -0.05]), 0.012, 0.008, { weights: (t) => [[BI.Head, 1 - t], [BI.HairA, t]], n: 6, caps: 2, ratio: 0.4 }); m.capsule('band', a, add(a, [-0.04, -0.12, -0.04]), 0.012, 0.008, { weights: (t) => [[BI.Head, 1 - t], [BI.HairA, t]], n: 6, caps: 2, ratio: 0.4 }); }

  // ── arms: deltoid, biceps and triceps, elbow, forearm, wrist; sleeves are a layer over them ──
  m.lod = bodyLod;
  const armR = 0.05 * AR * (0.8 + 0.2 * W);
  const sleeve = sp.sleeves ?? (top === 'longsleeve' || top === 'hoodie' ? 'long' : top === 'tee' ? 'short' : 'none');
  const outerSleeve = outer && (sp.outerKind ?? 'jacket') !== 'vest' && sp.outerKind !== 'hivis';
  const armRad = (y) => { // [radius side to side, radius front to back]
    const top0 = ySh + 0.045, d = (top0 - y);
    const k = lerp(0.6, 1.1, ss(0, 0.07, d)) // the shoulder cap: the arm comes out of the shoulder, no puff
      + 0.1 * gauss(y - (ySh - 0.06), 0.05) // deltoid
      + lerp(0, -0.2, ss(ySh - 0.02, yEl + 0.02, y)) // down to the elbow
      + 0.13 * gauss(y - (yEl - 0.07), 0.05) // forearm
      - 0.3 * ss(yEl - 0.07, yWr + 0.01, y); // the wrist
    if (hero) {
      const shoulder = gauss(y-ySh+.048, .060), biceps = gauss(y-ySh+.169, .057);
      if (sp.name === 'mika') {
        // Carry the shoulder into the upper arm without a second ridge
        // where the deltoid and biceps overlap.
        const elbow = gauss(y-yEl,.047), fore = gauss(y-yEl+.095,.077);
        return [armR*(k+.089*shoulder+.103*biceps-.118*elbow+.036*fore),
          armR*(k+.085*shoulder+.111*biceps-.091*elbow+.014*fore)];
      }
      const elbow = gauss(y-yEl,.043), fore = gauss(y-yEl+.084,.062);
      return [armR*(k+.077*shoulder+.104*biceps-.149*elbow+.047*fore),
        armR*(k+.142*shoulder+.154*biceps-.132*elbow+.011*fore)];
    }
    return [armR * k * 1.05, armR * k];
  };
  const armMod = (y) => (a) => 1 + 0.1 * gauss(y - (ySh - 0.13), 0.05) * gauss(wrapA(a - FRONT), 0.6) + 0.06 * gauss(y - (ySh - 0.12), 0.06) * gauss(wrapA(a - BACK), 0.8);
  // The triceps narrows into the point of the elbow. Keep the
  // brachioradialis high on the outer forearm and taper into the wrist.
  const armSurface = (y,sx) => {
    const base = armMod(y);
    if (!hero) return base;
    const tendon = gauss(y-yEl-.054,.047);
    const extensor = gauss(y-yEl+.079,.095);
    return a => base(a) - .112*tendon*gauss(wrapA(a-BACK),.87)
      + .068*extensor*gauss(wrapA(a-(sx>0 ? .48 : PI-.48)),.58);
  };
  for (const sx of [1, -1]) {
    const ax = sx * sw; const sd = sx > 0 ? 'L' : 'R';
    const ringA = (y, k = 1, add = 0, fl = null) => {
      const [ru, rv] = armRad(y), shape = armSurface(y,sx);
      return { c: [ax + sx*.008*gauss(y-ySh,.05), y, .004], U:X, V:Z, ru:ru*k+add, rv:rv*k+add,
        e:2.15, mod:fl ? a=>shape(a)+folds(y,a,fl) : shape };
    };
    const yTop = ySh + (hero ? -.026 : cutoff ? 0 : .02), yWristEnd = yWr + (hero ? .031 : -.005); // a cut-off shirt keeps the cloth over the top of the shoulder
    const sleeveEnd = outerSleeve || sleeve === 'long' ? yWr + 0.03 : sleeve === 'short' ? ySh - 0.15 : yTop;
    const sFolds = [[yEl + 0.04, 0.05, 0.012, BACK, 0.9], [yEl - 0.0, 0.045, 0.012, FRONT, 0.6], [yEl - 0.035, 0.04, 0.012, BACK, 0.9], [yEl + 0.08, 0.03, 0.014, null], [yWr + 0.06, 0.035, 0.012, null]];
    const skinY = ys(yWristEnd, Math.min(yTop, sleeveEnd + 0.02), hero ? .012 : .02).reverse();
    // Blend the shoulder into the trapezius instead of ending the arm
    // in a flat disk. Progressively draw the crown inward toward the neck.
    const dome = (k, add) => hero
      ? Array.from({length:10},(_,j)=>{
        // Keep the first derivative continuous into the upper arm. The
        // acromion sits medial to the deltoid, above its rounded belly.
        const theta = (10-j)*.152;
        const w = Math.cos(theta), pull = 1-w;
        const r = ringA(yTop,w*k,add*w);
        // Ease the fabric inward under the collar. The skin keeps
        // its full rounded cap underneath the jersey.
        r.c[0] -= sx*(add && !cutoff ? .046 : .031)*pull;
        r.c[1] += Math.sin(theta)*(cutoff ? .074+add : add ? .083 : .079);
        return r;
      })
      : [{ ...ringA(yTop + 0.02, 0.1, add * 0.3), mod: null, c: [ax - sx * 0.022, yTop + 0.02, 0.0] }, { ...ringA(yTop + 0.012, 0.8 * k, add * 0.7), mod: null, c: [ax - sx * 0.01, yTop + 0.012, 0.002] }];
    if (skinY.length > 1) m.loft('skin', [...(sleeveEnd >= yTop ? dome(1, 0) : []), ...skinY.map((y) => ringA(y))], { n: 20, weights: (k, P) => armW(P, sd), tile: 0.3 });
    if (cutoff && hero) {
      // Continue the knit over the inside of the same rounded shoulder.
      // Cut each arc at the armhole so lifting the arm retains the sleeve line.
      const inside = sx > 0 ? PI : 0;
      const shell = [...dome(1.038, .007), ...ys(ySh-.133, yTop, .009).reverse().map(y => ringA(y, 1.038, .007))];
      const cap = shell.map(r => {
        // Draw the edge into the underarm, rolling the last
        // rows into the side of the torso below the armpit.
        const turn = ss(ySh-.021,ySh-.136,r.c[1]);
        r.c[0] -= sx*.023*turn;
        r.rv *= 1-.25*turn;
        // Across the crown the section shrinks to a point. End both
        // bindings there without folding them around the outer arm.
        const half = PI*.5+.14+.34*ss(ySh,ySh+.053,r.c[1])-1.01*turn;
        return {...r, arc:[inside-half, inside+half]};
      });
      m.loft(shirtMat, cap, {n:20, arc:cap[0].arc, weights:(k,P)=>armW(P,sd), uvFn:sleeveUV});
      // Bind the cut edges along the moving deltoid on both sides.
      for (const end of [0,1]) {
        const tape=cap.map(r=>{
          const edge=r.arc[end], width=Math.min(.019/r.ru,(r.arc[1]-r.arc[0])*.5);
          return {...r,ru:r.ru+.003,rv:r.rv+.003,
            arc:end ? [edge-width,edge] : [edge,edge+width]};
        });
        m.loft(shirtMat,tape,{uvFn:bindingUV,n:3,arc:tape[0].arc,weights:(k,p)=>armW(p,sd)});
      }
    } else if (cutoff) { // where the sleeve was cut off: a rough lip of the shirt round the arm hole, frayed by hand, nothing over the top of the shoulder
      const inA = sx > 0 ? PI : 0, l0 = m.lod, yy = ys(ySh - 0.08, ySh + 0.012, 0.0065).reverse(); m.lod = 1;
      m.loft(shirtMat, yy.map((y, i) => { const t = (y - (ySh - 0.08)) / 0.092, w = (0.3 + 1.35 * Math.pow(Math.max(0, Math.sin(t * PI)), 0.8)) + 0.2 * (noise1(i * 1.7, 31 + sx) - 0.5) + 0.12 * (noise1(i * 4.1, 37 + sx) - 0.5), r = ringA(y, 1.03, 0.006); return { ...r, arc: [inA - w, inA + w] }; }), { n: 8, arc: [inA - 1.6, inA + 1.6], weights: (k, P) => armW(P, sd), tile: shirtTile,uvFn:spareUV });
      m.lod = l0;
    }
    if (sleeveEnd < yTop) {
      const mat = outerSleeve ? 'outer' : shirtMat, th = outerSleeve ? 0.018 : 0.007;
      const yy = ys(sleeveEnd, yTop, 0.018).reverse();
      const rr = [...dome(1.03, th), ...yy.map((y) => ringA(y, 1.03, th, sFolds))];
      if (sp.name === 'rook') {
        // Two scarlet tapes follow the rolled edge on the short sleeve.
        // Use the same surface and weights for the turn under the hem.
        const edge = rr.pop();
        const row = (rise, extra) => ({...edge,c:add(edge.c,[0,rise,0]),
          ru:edge.ru+extra,rv:edge.rv+extra});
        rr.push(row(.009,.002),row(.002,.003),row(-.003,.001),row(-.003,-.013));
        for (const [lo,hi] of [[.002,.011],[.016,.020]]) {
          const tape = [row(hi,.004),row(lo,.0045)];
          m.loft(mat,tape,{n:22,weights:(k,p)=>armW(p,sd),uvFn:bindingUV});
        }
      } else rr.push({ ...ringA(sleeveEnd, 1.04, th + 0.003), c: [ax, sleeveEnd - 0.005, 0.004] }); // the cuff
      m.loft(mat, rr, { n: 22, weights: (k, P) => armW(P, sd), tile: 0.4, uvFn:hero ? sleeveUV : spareUV });
      if (outerSleeve && sleeve !== 'long') { /* the jacket hides the shirt sleeve */ }
    }
    if (sp.pads) m.ellipsoid(sp.padMat ?? 'pad', [ax + sx * 0.035, ySh + 0.04, 0], 0.085 * (0.8 + 0.2 * W), 0.05, 0.095 * (0.8 + 0.2 * W), { weights: () => [[BI.Chest, 0.4], [BI['UpperArm' + (sx > 0 ? 'L' : 'R')], 0.6]], steps: 6, n: 16, e: 2.4 });
    if (sp.spikes) for (let i = 0; i < 3; i++) { const base = [ax + sx * (0.05 + 0.02 * i), ySh + 0.08 - 0.012 * i, -0.04 + 0.04 * i]; m.cone('buckle', base, add(base, [sx * 0.03, 0.05, 0]), 0.012, { weights: () => [[BI['UpperArm' + (sx > 0 ? 'L' : 'R')], 1]], n: 6 }); }
    if (sp.bracers) m.loft('metal', ys(yWr + 0.02, yEl - 0.04, 0.02).reverse().map((y) => ringA(y, 1.12, 0.012)), { n: 18, weights: (k, P) => armW(P, sd), tile: 0.3 });
    if (sp.wristband && !hero) m.loft('band', [ringA(yWr + 0.05, 1.12, 0.008), ringA(yWr + 0.015, 1.12, 0.008)], { n: 16, weights: (k, P) => armW(P, sd), tile: 0.3 });
    // the hand: a palm, four fingers (heroes also bend the tips at FingX3), a
    // thumb on its own bone; the clips pose them open, as fists or gripping
    const hg = handGeom(sp, sx, world), s = hg.s, hm = sp.gloves ? 'glove' : 'skin';
    const H = BI['Hand' + sd], F1 = BI['Fing' + sd + '1'], F2 = BI['Fing' + sd + '2'], TH = BI['Thumb' + sd], LA = BI['LowerArm' + sd];
    const { hx, hy } = hg, ky = hg.k1[1], kx = hg.k1[0];
    if (!hero) {
      const palm = ys(ky + 0.006 * s, hy + 0.005, 0.01).reverse().map((y) => { const t = ss(hy, ky, y); return { c: [hx - sx * 0.002 * s * t, y, 0.004 * s], U: X, V: Z, ru: 0.021 * s * (1 - 0.1 * t), rv: 0.044 * s * (1 + 0.1 * gauss(t - 0.7, 0.3)), e: 3.0, mod: (a) => 1 + 0.12 * gauss(wrapA(a - (sx > 0 ? PI : 0)), 0.5) * gauss(t - 0.45, 0.3) }; });
      palm.push({ c: [kx, ky - 0.004 * s, 0.004 * s], U: X, V: Z, ru: 0.012 * s, rv: 0.036 * s, e: 3 });
      m.loft(hm, palm, { n: 18, weights: (k, P) => (P[1] > hy - 0.01 ? [[H, 0.7], [LA, 0.3]] : [[H, 1]]), tile: 0.2 });
    } else {
      // Wrist tape and padding flex separately from the curled fingers.
      const tape = sp.gloves ? 'glove' : 'band';
      // Follow the wrist into the narrower heel of the hand. Roll both
      // ends under the padding so a raised guard never exposes the tube.
      const wrap = (mat, rows, slope = 0) => m.loft(mat, rows.map(([y,thick]) => {
        const ring = ringA(yWr+y,1.065,thick);
        const blend = ss(.022,-.018,y);
        ring.ru = lerp(ring.ru,.027*s+thick,blend);
        ring.rv = lerp(ring.rv,.041*s+thick,blend);
        if (slope) ring.V = [0,slope,1];
        return ring;
      }), {n:16,weights:(k,p)=>armW(p,sd),tile:.17});
      wrap(tape,[[.062,.002],[.057,.006],[.023,.006],[.003,.006],
        [-.009,.005],[-.016,.005],[-.019,-.005]]);
      wrap('sole',[[.067,-.006],[.067,.004],[.064,.007],[.053,.008],[.051,.005]]);
      // Leather cuffs have a bound edge. The cloth wraps overlap at
      // an angle across the wrist, with their selvedge turned out.
      if (sp.gloves) {
        wrap('sole',[[.011,.005],[.009,.008],[.003,.008],[.001,.005]]);
        wrap(tape,[[.048,.005],[.046,.008],[.018,.008],[.016,.005]]);
      } else {
        wrap(tape,[[.043,.005],[.04,.010],[.019,.009],[.017,.005]],.18);
        wrap(tape,[[.023,.006],[.021,.012],[.003,.010],[.001,.005]],-.16);
      }
      const palmPad = (mat, x, y, z, w, h, d) => m.ellipsoid(mat,
        [hx+sx*x*s,hy-y*s,z*s],w*s,h*s,d*s,{bone:H,n:10,steps:5,e:3.1});
      palmPad(tape,.001,.016,0,.032,.037,.045);
      palmPad(tape,.006,.048,.002,.029,.047,.057);
      if (sp.name === 'mika') {
        // Sit the patch above the wrap's 35 mm back surface. A buried
        // patch only showed through in two spots between the knuckles.
        palmPad('sole',.034,.041,.002,.005,.016,.033);
        for (const z of [-.009,.002,.013]) {
          palmPad(shirtMat,.038,.041,z,.0025,.009,.003);
        }
      } else palmPad(sp.gloves ? 'glove' : 'sole',.026,.044,.005,.008,.016,.034);
      for (const z of [-.034,-.011,.012,.035]) palmPad(tape,.011,.075,z,.023,.026,.016);
    }
    const padding = hero && sp.gloves ? 1.23 : 1;
    const FL = [[0.04, 1.0, 0.052], [0.014, 1.04, 0.058], [-0.012, 0.98, 0.054], [-0.036, 0.86, 0.042]]; // z, thickness, distal length
    for (const [fz, th, l2] of FL) {
      const z = fz * s, r = 0.0122 * s * th * padding, K = [kx, ky + 0.006 * s, z], J = [kx, hg.k2[1], z], T = [kx - sx * 0.003 * s, hg.k2[1] - l2 * s, z];
      m.capsule(hm, K, J, r * 1.05, r, { n: 10, caps: 1, rings: 2, weights: (t) => (t < 0.25 ? [[H, 0.5 - 2 * t], [F1, 0.5 + 2 * t]] : t > 0.85 ? [[F1, 1 - (t - 0.85) * 3.3], [F2, (t - 0.85) * 3.3]] : [[F1, 1]]) });
      if (hero) {
        // A common crease across the four digits keeps each hero to
        // two extra joints. Vary pad length and taper beyond that crease.
        const F3 = skinJoints['Fing'+sd+'3'];
        const tip = t => [kx-sx*.005*s*t*t, J[1]-l2*s*t, z*(1-.055*t)];
        const rings = [[-.12,.47],[0,1.03],[.22,.97],[.43,.89],[.56,.92],[.7,.88],[.84,.82],[.96,.72],[1.06,.45],[1.09,.08]];
        m.loft(hm, rings.map(([t,w])=>({ c:tip(t), U:X, V:Z, ru:r*w, rv:r*w, e:2.35 })), {
          n:10, tile:.12, weights:k=>{
            if (k<2) return k ? [[F1,.4],[F2,.6]] : [[F1,.72],[F2,.28]];
            const curl = ss(.016,.038,l2*rings[k][0]);
            return [[F2,1-curl],[F3,curl]];
          }
        });
        if (!sp.gloves) {
          m.ellipsoid('nail',add(tip(.85),[sx*.7*r,0,0]),.003*s,.008*s,.65*r,{bone:F3,steps:3,n:6,e:3});
          // Short finger loops carry the hand wrap over the first joint.
          if (sp.name === 'mika') {
            // The wrap crosses the entire proximal phalanx. Rotate its
            // leading edge with the knuckle to keep a closed guard covered.
            m.capsule('band',K,[kx,ky-.032*s,z],r*1.16,r*1.13,{bone:F1,n:10,caps:2,rings:1});
          } else {
            m.capsule('band', [kx,ky,z], [kx,ky-.019*s,z], r*1.15,r*1.12,
              {n:10,caps:2,rings:1,weights:t=>[[H,.45*(1-t)],[F1,.55+.45*t]]});
          }
        }
        continue;
      }
      m.capsule(hm, J, T, r * 0.98, r * 0.82, { n: 10, caps: 2, rings: 2, weights: (t) => (t < 0.15 ? [[F1, 0.5 - 3.3 * t], [F2, 0.5 + 3.3 * t]] : [[F2, 1]]) });
      if (!sp.gloves) m.ellipsoid('nail', add(T, [sx * r * 0.72, 0.009 * s, 0]), 0.0035 * s, 0.01 * s, r * 0.72, { bone: F2, steps: 3, n: 6, e: 3 }); // a nail on the back of the tip
    }
    // The thumb bends back across the index and middle fingers.
    const tb = hg.tb;
    const tm = add(tb,hero ? mul([-sx*.012,-.032,.024],s) : mul(norm([-sx*.3,-.75,.6]),.036*s));
    const tt = add(tm,hero ? mul([sx*.004,-.034,-.007],s) : mul(norm([-sx*.25,-.85,.45]),.036*s));
    if (hero) {
      // Thenar pad bridges the thumb and palm as the thumb crosses
      // the fingers. Keep the base on the hand as the tip opposes.
      m.capsule(sp.gloves ? hm : 'band', [hx-sx*.009*s,hy-.021*s,.019*s],
        tm,.027*s,.018*s,{n:12,caps:3,rings:3,
          weights:t=>[[H,1-.85*t],[TH,.85*t]]});
    }
    if (!hero) m.capsule(hm, tb, tm, 0.017 * s, 0.014 * s, { n: 10, caps: 2, rings: 3, weights: (t) => [[H, 0.6 * (1 - t)], [TH, 0.4 + 0.6 * t]] });
    if (hero && !sp.gloves) {
      // A thumb loop joins the wrist tape to the base of the thumb.
      m.capsule('band',tb,tm,.019*s,.016*s,{n:10,caps:2,rings:3,
        weights:t=>[[H,.6*(1-t)],[TH,.4+.6*t]]});
    }
    m.capsule(hm, tm, tt, 0.0135 * s * padding, 0.011 * s * padding, { n: 10, caps: hero ? 3 : 2, rings: 3, endRadius: hero ? .0001 : undefined, bone: TH });
  }

  // ── legs: thigh, knee, calf, ankle; trousers are a layer over them ──
  const legR = 0.078 * LG * (0.8 + 0.2 * W);
  const legRad = (y) => {
    const k = 1.1 + 0.1 * gauss(y - (yHip - 0.1), 0.09) - 0.46 * ss(yHip - 0.06, yKn + 0.03, y) // thigh to knee
      + 0.2 * gauss(y - (yKn - 0.13), 0.075) // calf
      - 0.3 * ss(yKn - 0.12, yAn + 0.07, y); // ankle
    const thin = bottom === 'briefs' ? 1 - 0.1 * ss(yHip - 0.05, yKn, y) - 0.1 * ss(yKn, yKn - 0.1, y) : 1; // bare legs: spindly, the shins thinnest
    if (hero) {
      const quad = gauss(y-yHip+.175,.103), vastus = gauss(y-yKn-.079,.067);
      const calf = gauss(y-yKn+.133,.10), shin = gauss(y-yKn+.26,.11);
      return [legR*(k+.076*quad+.14*vastus-.108*calf+.05*shin),
        legR*(k+.172*quad+.13*vastus+.04*calf+.087*shin)];
    }
    if (bottom === 'shorts') {
      // Carry the knee into the shin and ease the taper into the ankle.
      const knee = gauss(y-yKn+.017,.067), shin = ss(yKn-.115,yAn+.073,y);
      return [legR*(k+.109*knee+.135*shin),legR*(k+.086*knee+.20*shin+.05)];
    }
    return [legR * k * thin, legR * k * 1.04 * thin];
  };
  const legMod = (y, sx) => (a) => 1 + 0.08 * gauss(y - (yHip - 0.16), 0.08) * gauss(wrapA(a - (FRONT - sx * 0.4)), 0.7) + 0.16 * gauss(y - (yKn - 0.13), 0.07) * gauss(wrapA(a - BACK), 0.8) + 0.08 * gauss(y - yKn, 0.03) * gauss(wrapA(a - FRONT), 0.5) + 0.04 * gauss(y - (yHip - 0.12), 0.1) * gauss(wrapA(a - (sx > 0 ? 0 : PI)), 0.6);
  const pantsEnd = sp.cuffs ? yAn + 0.11 : bottom === 'briefs' ? yHip - 0.05 : bottom === 'shorts' ? yKn + 0.1 : bottom === 'none' ? yHip + 0.1 : sp.boots ? yAn + 0.2 : yAn + 0.075;
  const loose = bottom === 'cargo' ? 0.02 : bottom === 'tight' || bottom === 'briefs' ? 0.004 : bottom === 'jeans' ? 0.014 : 0.02;
  for (const sx of [1, -1]) {
    const lx = sx * hw; const sd = sx > 0 ? 'L' : 'R';
    // the inner side of each leg stops 5 mm short of the midline (a soft cap): thighs that meet press flat against each
    // other the way flesh and cloth do, instead of passing through and fusing into one column that reads as short legs
    const innerCap = (ru, m0) => (a) => { const m = m0(a), c = Math.cos(a), inw = -sx * Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.1); if (inw <= 0) return m; const cap = (hw - 0.005) / (ru * inw); return m <= cap ? m : cap + (m - cap) * 0.15; };
    const ringL = (y, k = 1, add = 0, fl = null) => { const [ru, rv] = legRad(y); const R = ru * k + add; return { c: [lx, y, 0.0], U: X, V: Z, ru: R, rv: rv * k + add, e: 2.1, mod: innerCap(R, fl ? (a) => legMod(y, sx)(a) + folds(y, a, fl) : legMod(y, sx)) }; };
    const yTop = yHip + (hero ? .066 : .07);
    const pFolds = [[yKn + 0.05, 0.05, 0.014, BACK, 0.8], [yKn - 0.01, 0.04, 0.012, BACK, 0.8], [yKn + 0.02, 0.035, 0.014, FRONT, 0.5], [yHip - 0.06, 0.03, 0.015, FRONT + sx * 0.5, 0.5],
      [pantsEnd + 0.05, 0.05, 0.012, null], [pantsEnd + 0.1, 0.04, 0.012, null], [pantsEnd + 0.16, 0.03, 0.015, FRONT, 1]];
    if (bottom === 'cargo') pFolds.push([yHip - 0.25, 0.06, 0.045, sx > 0 ? 0 : PI, 0.45]); // side pockets
    if (pantsEnd > yAn + 0.03) m.loft(bottom === 'briefs' ? 'legs' : 'skin', ys(yAn + 0.02, pantsEnd + (bottom === 'briefs' ? 0.1 : 0.02), 0.025).reverse().map((y) => ringL(y)), { n: 20, weights: (k, P) => legW(P, sd), tile: 0.3 });
    const hangs = bottom === 'jeans' || bottom === 'cargo' || bottom === 'joggers', kneeR = legRad(yKn)[0];
    const rr = ys(pantsEnd, yTop, 0.022).reverse().map((y) => { const r = ringL(y, 1.05, loose + 0.01 * ss(yKn, yAn, y) * (bottom === 'jeans' ? 1 : 0), bottom === 'none' ? null : pFolds); if (hero && hangs && y < yKn) {
      const u = ss(yKn, pantsEnd, y);
      const pad = (bottom === 'cargo' ? .016 : .009) * gauss(y-yKn+.046,.074);
      r.ru = Math.max(r.ru, kneeR*(1.16-.31*u)+loose) + pad;
      r.rv = Math.max(r.rv, kneeR*(1.19-.32*u)+loose) + pad;
    } else if (hangs && y < yKn) { r.ru = Math.max(r.ru, lerp(kneeR * 1.06 + loose, kneeR * 1.1 + loose, ss(yKn, yAn, y))); r.rv = Math.max(r.rv, lerp(kneeR * 1.08 + loose, kneeR * 1.16 + loose, ss(yKn, yAn, y))); } return r; });
    if (hero) {
      // Each leg becomes half of a continuous seat. The inner arcs meet
      // down the front, under the crotch and up the back. Their vertices
      // are anchored to the pelvis along the seam during wide steps.
      const hip = ringAt(yTop,1.04,1.05,.006,torsoMod(yTop));
      const signed = v=>Math.sign(v)*Math.pow(Math.abs(v),2/hip.e);
      for (const r of rr) {
        const y = r.c[1];
        if (y < yHip-.20) continue;
        r.shape = (p,a)=>{
          const ca = Math.cos(a), sa = Math.sin(a), inside = Math.max(0,-sx*ca);
          const mod = hip.mod(a);
          const t = ss(yHip-.20,yTop,y);
          // Carry the greater trochanter out along the top of the thigh,
          // with the outside contour flattening as it crosses the joint.
          p[0] -= sx * .011 * gauss(y-yHip+.153,.11) * Math.max(0,sx*ca);
          p[0] += sx * .012 * gauss(y-yHip+.032,.077) * Math.max(0,sx*ca);
          p[0] = lerp(p[0], sx*hip.ru*signed(Math.max(0,sx*ca))*mod,t);
          p[1] -= .088*inside*t;
          p[2] = lerp(p[2], hip.c[2]+hip.rv*signed(sa)*mod,t);
          p[2] -= .014*gauss(y-yHip+.112,.074)*Math.max(0,sa);
        };
      }
    }
    rr.push({ ...ringL(pantsEnd, 1.08, loose + 0.006), c: [lx, pantsEnd - 0.006, 0] });
    if (bottom === 'briefs') { // cut high on the hip: the leg opening climbs to the outside; a limp elastic edge
      const cut = (a) => 0.035 * Math.max(0, Math.cos(a) * sx) - 0.012 * Math.max(0, -Math.cos(a) * sx);
      rr.forEach((r, i) => { const t = i / (rr.length - 1); r.mod = null; r.dy = (a) => cut(a) * t * t; });
      rr.pop(); rr.push({ ...ringL(pantsEnd, 1.07, loose + 0.004), c: [lx, pantsEnd, 0], mod: null, dy: cut }, { ...ringL(pantsEnd - 0.004, 1.03, loose - 0.002), c: [lx, pantsEnd - 0.004, 0], mod: null, dy: cut });
      // dark socks, pulled to mid shin and slipping
      m.loft('sole', [[yAn - 0.02, 1.1, 0.006], [yAn + 0.08, 1.09, 0.007], [yAn + 0.15, 1.1, 0.008], [yAn + 0.178, 1.11, 0.009], [yAn + 0.184, 1.0, 0.002]].reverse().map(([y, k, ad]) => ({ ...ringL(y, k, ad), mod: null, dy: (a) => 0.008 * Math.sin(a * 2 + sx) })), { n: 16, weights: (k, P) => legW(P, sd), tile: 0.3 });
    }
    const legLod = m.lod;
    if (hero) m.lod = 1;
    // Mirror the denim cut so its pockets only appear on the outer hips.
    const cutUV = sp.name==='rook' && sx<0 ? (p,k,j,n,a)=>legUV(p,k,j,n,PI-a) : legUV;
    m.loft(bottom === 'none' ? 'skin' : 'pants', rr, { n: hero ? 32 : 24, weights: (k, P) => legW(P, sd), tile: 0.5, uvFn:cutUV });
    m.lod = legLod;
    if (sp.cuffs) { // turned-up hems: a band of the lighter reverse of the denim, a rolled top edge and a stitched lower fold
      const cy = pantsEnd - 0.004, ch = 0.068, cl = loose + 0.016;
      m.loft('cuff', [[cy - 0.004, 1.06, cl - 0.002], [cy, 1.1, cl + 0.002], [cy + 0.01, 1.1, cl + 0.004], [cy + ch * 0.5, 1.1, cl + 0.002], [cy + ch - 0.008, 1.1, cl + 0.005], [cy + ch, 1.1, cl + 0.002], [cy + ch + 0.004, 1.05, cl - 0.006]].reverse().map(([y, k, a]) => ({ ...ringL(y, k, a), c: [lx, y, 0] })), { n: 24, weights: (k, P) => legW(P, sd), tile: 0.3 });
    }
    if (bottom === 'joggers' || (bottom === 'tight' && !hero)) m.loft('band', ys(yHip - 0.35, yHip - 0.02, 0.03).reverse().map((y) => ringL(y, 1.05, loose + 0.003)), { n: 4, arc: sx > 0 ? [-0.12, 0.12] : [PI - 0.12, PI + 0.12], weights: (k, P) => legW(P, sd), tile: 0.3 }); // a side stripe
    if (sp.kneepads) m.ellipsoid('pad', [lx, yKn + 0.01, legR * 0.85], 0.05, 0.06, 0.03, { weights: () => hero ? [[skinJoints['Patella'+sd],1]] : [[BI['LowerLeg'+sd],.5],[BI['UpperLeg'+sd],.5]], steps: 5, n: 14 });
    // footwear: a loft heel to toe with a thick sole, boots with a shaft
    const f = B('Foot' + (sx > 0 ? 'L' : 'R')), F = BI['Foot' + (sx > 0 ? 'L' : 'R')], fs = sp.foot ?? 1.12, wsh = (0.82 + 0.18 * W) * fs;
    if (sp.sneakers) {
      // Keep the arch, ball and toe spring even on crowd rigs. Eight points
      // around each section, with the outsole and upper on the same last.
      const lod = m.lod;
      m.lod = 1;
      const last = [ // z, half width, lift, height of upper
        [-.108,.004,.016,.048],[-.086/(fs*.82),.045,0,.098],[-.060,.055,0,.125],
        [.004,.053,.005,.139],[.055,.056,.003,.115],[.114,.061,0,.084],
        [.168,.057,0,.069],[.195/(fs*.82),.040,0,.057],[.230,.006,.019,.044]
      ];
      const layer = (mat,n,profile) => m.loft(mat,last.map(([z,w,h,top])=>{
        const [lo,hi,k] = profile(h,top);
        return {c:[lx,(lo+hi)/2,z*fs*.82],U:X,V:Y,ru:w*wsh*k,rv:(hi-lo)/2,e:3.6};
      }),{bone:F,n,tile:.27});
      const floor = yAn-.044;
      layer('sole',8,h=>[floor+h,floor+h+.020,1.05]);
      layer('shoe',8,(h,top)=>[h+.012,top,1]);
      // Raised side tape and laces. Reuse the
      // existing material groups so palette swaps need no extra draws.
      for (const side of [-1,1]) {
        m.loft('band',[[-.087,.045,.080,.004],[-.052,.054,.084,.013],
          [.018,.054,.051,.011],[.094,.060,.066,.004]].map(([z,x,y,h])=>({
          c:[lx+side*x*wsh,y,z*fs*.82],U:X,V:Y,ru:.006,rv:h
        })),{n:4,bone:F,tile:.2});
      }
      for (let i=0;i<3;i++) {
        const z=.057+i*.022;
        m.loft('band',[-1,-.6,.6,1].map(x=>({
          c:[lx+.045*x*wsh,.117-i*.011-.015*x*x,z*fs*.82+x*(i%2?.004:-.004)],
          U:Y,V:Z,ru:.004,rv:.006
        })),{n:4,bone:F,tile:.12});
      }
      const cuff = (mat,rows) => m.loft(mat,rows.map(([y,x,z])=>({
        c:[lx,y,0],U:X,V:Z,ru:x,rv:z,e:2.35
      })),{n:10,weights:(k,p)=>legW(p,sd),tile:.21});
      cuff('shoe',[[.144,.043,.051],[.135,.058,.068],[.102,.063,.079],[.074,.052,.065]]);
      if (bottom==='shorts') {
        cuff('sole',[[.250,.042,.048],[.247,.05,.055],[.222,.047,.052],
          [.164,.041,.047],[.122,.044,.05],[.09,.04,.044]]);
        for (const y of [.241,.224]) cuff('band',[[y,.051,.056],[y-.009,.050,.055]]);
      }
      m.lod = lod;
    } else {
      const sh = [[-0.1, 0.034, 0.03], [-0.09, 0.05, 0.06], [-0.04, 0.055, 0.072], [0.03, 0.057, 0.062], [0.1, 0.058, 0.052], [0.16, 0.052, 0.042], [0.2, 0.038, 0.032], [0.225, 0.016, 0.018]];
      m.loft('shoe', sh.map(([z, w, h]) => ({ c: [f[0], 0.022 + h * 0.5, f[2] + z * fs * 0.82], U: X, V: Y, ru: w * wsh, rv: h * 0.55 * fs, e: 2.6 })), { n: 18, weights: (k, P) => { const t = (hero ? .09 : .4) * ss(yAn - 0.03, yAn + 0.03, P[1]); return [[F, 1 - t], [BI['LowerLeg' + sd], t]]; }, tile: 0.3 });
      if (!hero && travelSpeed[sp.name]) {
        // Preserve the broad work boots but put the loaded heel and
        // toe on the same pivots the leg solver rolls around.
        const lod = m.lod;
        m.lod = 1;
        const thick = sp.boots ? .032 : .025;
        const tread = [[-.104,.014,.013],[-.086,.053,0],[-.046,.060,0],
          [.016,.054,.007],[.096,.064,0],[.155,.061,0],[.195,.044,0],[.214,.009,.016]];
        m.loft('sole',tread.map(([z,w,h])=>({
          c:[lx,yAn-.044+h+thick/2,z],U:X,V:Y,ru:w*wsh,rv:thick/2,e:3.4
        })),{n:8,bone:F,tile:.28});
        m.lod = lod;
      } else if (!hero) m.loft('sole', [[-0.104, 0.05], [-0.06, 0.06], [0.12, 0.064], [0.2, 0.046], [0.232, 0.02]].map(([z, w]) => ({ c: [f[0], 0.014, f[2] + z * fs * 0.82], U: X, V: Y, ru: w * wsh * 1.06, rv: 0.016 * fs, e: 3.2 })), { n: 14, bone: F, tile: 0.3 });
    }
    if (sp.boots) m.loft('shoe', ys(yAn - 0.01, sp.cuffs ? yAn + 0.1 : yAn + 0.22, 0.03).reverse().map((y) => ringL(y, 1.1, 0.016 + loose * 0.3)).concat([{ ...ringL(yAn - 0.02, 1.15, 0.02), c: [lx, yAn - 0.02, 0.01] }]), { n: 18, weights: (k, P) => legW(P, sd), tile: 0.3 });
    if (hero) {
      // Fit the pockets and knee pads to the actual trouser sections.
      const ww = (k,p) => legW(p,sd);
      const panel = (mat, high, low, arc, inset) => {
        const rings = rr.filter(r => r.c[1] <= high && r.c[1] >= low)
          .map(r => ({...r,ru:r.ru+inset,rv:r.rv+inset}));
        if (rings.length >= 2) m.loft(mat,rings,{arc,n:arc?9:19,weights:ww,tile:.27,uvFn:mat==='pants' ? spareUV : null});
      };
      const outerA = sx > 0 ? 0 : PI;
      if (bottom === 'cargo') {
        // Match the trouser mesh's angular samples and ring heights. Offset
        // after shaping the seat so the pocket stays outside the upper leg.
        const lod = m.lod;
        m.lod = 1;
        const step = PI/16;
        const rows = rr.filter(r=>r.c[1] <= yHip-.122 && r.c[1] >= yHip-.323);
        const layer = (mat,start,end,half,n,depth,uvFn) => {
          const rings = rows.slice(start,end+1).map((r,i)=>({
            ...r, shape:(p,a)=>{
              r.shape?.(p,a);
              const d = depth(i,Math.abs(a-outerA)/step);
              p[0] += d*Math.cos(a);
              p[2] += d*Math.sin(a);
            }
          }));
          m.loft(mat,rings,{arc:[outerA-half,outerA+half],n,weights:ww,tile:.27,uvFn});
        };
        const last = rows.length-1;
        // Turn the gusset into the trouser seam and roll the lower edge
        // of the flap back against the pouch. Separate UVs for the hems.
        layer('pants',0,last,3*step,6,(i,j)=>
          Math.min(i,last-i,3-j)<.5 ? .0015 : .022+.003*j,
          (p,k,j,n)=>[.06+.36*j/n,.944-.063*k/last]);
        layer('pants',0,4,3*step,6,(i,j)=>
          .003+[0,.031,.034,.036,.021][i]*(1-.96*ss(2,3,j)),
          (p,k,j,n)=>[.56+.36*j/n,.941-.014*k]);
        layer('belt',1,5,.094,3,i=>[.034,.042,.043,.033,.022][i]);
        const r=rows[2], p=[lx+sx*r.ru*r.mod(outerA),r.c[1],0];
        r.shape?.(p,outerA);
        p[0]+=sx*.043;
        m.ellipsoid('buckle',p,.004,.008,.008,{n:8,steps:4,weights:ww});
        m.lod = lod;
        panel('belt',yKn+.14,yKn+.087,null,.007);
        if (sp.kneepads) {
          panel('pad',yKn+.086,yKn-.11,[FRONT-1.04,FRONT+1.04],.018);
          panel('band',yKn-.055,yKn-.105,[FRONT-.94,FRONT+.94],.022);
        }
      } else if (bottom === 'tight') {
        panel('band',yKn+.13,pantsEnd,[outerA-.18,outerA+.18],.004);
        panel('shoe',yKn+.16,yKn+.072,[outerA-.38,outerA+.38],.006);
      }
      // Ankle collars, stacked soles, laces and reinforced toes share the
      // existing material groups with the footwear.
      const lining = sp.boots ? 'belt' : 'band';
      const collar = sp.boots ? pantsEnd+.022 : yAn+.114;
      const bootRing = (y,ex) => {
        const r = ringL(y,1.1,.022+ex);
        r.ru = Math.max(r.ru,.058+ex);
        r.rv = Math.max(r.rv,.067+ex);
        return r;
      };
      // A padded heel cup bridges the shin to the horizontal foot in a deep lunge.
      m.ellipsoid('shoe',[lx,.076,-.008],.057,.053,.074,{n:16,steps:7,bone:F,e:2.3});
      m.loft('shoe',[bootRing(collar,.002),bootRing(collar-.024,.007),bootRing(.114,.002),bootRing(.089,.002),bootRing(.067,.001),bootRing(.05,.001)],
        {weights:ww,n:18,tile:.22});
      m.loft(lining,[bootRing(collar+.006,.001),bootRing(collar,.009),bootRing(collar-.023,.009)],
        {weights:ww,n:18,tile:.19});
      // Sections run from the heel bevel through the arch, ball and toe spring.
      // The two contact patches sit at the same height as the animation probes.
      const boot = sp.boots, floor = yAn-.044;
      const tread = [
        [-.11,.002,.016],[-.104,.047,.008],[-.086/(fs*.82),.056,0],[-.043,.060,0],
        [.003,.056,boot ? .014 : .006],[.05,.057,boot ? .012 : .003],[.095,.062,0],
        [.15,.059,0],[.195/(fs*.82),.042,0],[.224,.030,.008],[.232,.002,.017]
      ];
      const layer = (mat,base,thick,width) => m.loft(mat,tread.map(([z,w,h])=>({
        c:[lx,floor+base+thick/2+h,f[2]+z*fs*.82],U:X,V:Y,
        ru:w*wsh*width,rv:thick/2,e:4
      })),{n:12,bone:F,tile:.28});
      layer('sole',0,boot ? .024 : .012,1.08);
      layer(boot?'belt':'shoe',boot ? .020 : .009,boot ? .014 : .025,1.1);
      // Let the side panel climb over the heel and fall away at the instep.
      // Use the outfit colours already bound for each fighter.
      const trim = boot ? 'belt' : sp.name==='jet' ? 'pad' : 'band';
      for (const side of [-1,1]) {
        const stripe = boot
          ? [[-.079,.045,.076,.006],[-.044,.058,.079,.019],[.004,.065,.059,.018],[.058,.062,.046,.004]]
          : [[-.065,.025,.074,.004],[-.047,.055,.087,.016],[.006,.067,.066,.016],[.045,.065,.055,.012],[.116,.048,.071,.002]];
        m.loft(trim,stripe.map(([z,x,y,h])=>({
          c:[lx+side*x*wsh,y,z],U:X,V:Y,ru:.007,rv:h,e:3
        })),{bone:F,n:8,tile:.21});
      }
      m.ellipsoid('shoe',[lx,.062,.097],.057*wsh,.042,.082,{n:14,steps:6,bone:F,e:3});
      for (let i=0;i<4;i++) {
        const z = .058+.021*i, y = .111-.003*i;
        // Wrap each lace over the tongue so its tips disappear into the upper.
        m.loft(boot?'belt':'sole',[-1,-.65,0,.65,1].map(x=>({
          c:[lx+.046*x,y-.029*x*x,z+.008*x*(i%2?1:-1)],U:Y,V:[0,0,1],ru:.004,rv:.006
        })),{bone:F,n:6,tile:.1});
      }
    }
  }
  return { m, world };
}

/** skin tones lose a little saturation so they read as skin, not orange plastic, under a warm key */
// where the pompadour's slicked sides meet the skin (ring height by loft angle): the shell sinks under the skin below it, and
// the face texture paints a fading band of strands under it
const desat = (c, k) => { const l = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]; return c.map((x) => lerp(x, l, k)); };
/** the skin colour a sheet's hex becomes, on the body's material and under the face's paint alike (looks.c skin_lin does the same): the street's warm lights add the rest */
const skinOf = (h) => desat(hexRaw(h), 0.2).map((x) => x * 0.95);
/** the face and eye textures each character wears */
function writeFace(sp) {
  const { M } = skeleton(sp), p = sp.paint ?? {};
  const skin = skinOf(sp.colors.skin), hair = hexRaw(sp.colors.hair), col = (h) => (h == null ? undefined : Array.isArray(h) ? h : hexRaw(h));
  const t = paintFace(M, {
    hero: sp.hero, seed: seedLen(sp) * 7 + seedChar(sp), skin, hair: col(p.beardColor) ?? hair, brow: col(p.browColor) ?? hair.map((c) => c * 0.75),
    stubble: p.stubble ?? (sp.stubble ? 1 : 0), shadow: p.shadow ?? (sp.stubble ? 0.6 : 0), goatee: sp.goatee, chinstrap: p.chinstrap,
    frown: sp.frown, age: p.age ?? 0, freckles: p.freckles, ruddy: p.ruddy, lipstick: col(sp.lip), shadowCol: col(p.eyeShadow), shadowAmt: p.eyeShadowAmt,
    liner: p.liner, rouge: col(p.rouge), war: col(sp.war), scars: p.scars ?? (sp.scar ? [[0.3, 0.32, 0.5, -0.12, 0.012, true]] : []), tattoos: p.tattoos,
    mole: p.mole, scalp: p.scalp, crestFade: p.crestFade, browSparse: p.browSparse, browSlit: p.browSlit,
    hairEdge: sp.hair === 'pompadour' ? pompEdge : ['crop', 'long', 'ponytail', 'bun', 'cap', 'capback', 'foamcap', 'hardhat', 'tophat', 'spiky'].includes(sp.hair) ? (a) => hairlineEdge(a, sp.hairlineH ?? 0.56, sp.recede ?? 0.08) : undefined, hairFade: sp.hair === 'pompadour' ? 0.14 : 0.09,
  }, 512);
  writeSet(TEX, 'face_' + sp.name, t, 2.2);
  writeSet(TEX, 'eye_' + sp.name, paintEye(sp.eyes ? hexRaw(sp.eyes) : col(p.iris) ?? [0.3, 0.19, 0.1], 128, seedLen(sp), false, sp.hero), 1.0);
}
// The file carries the shading (glTF material extensions, read by the engine's glTF loading), so the game converts
// nothing: ordinary cloth is matte with a soft grazing sheen and little specular; leather a thin clear coat; skin a
// moderate roughness with skin shading (extras.skin_shading: wrap and translucency) and a faint sheen; eyes a wet coat;
// hair a sheen, and hair cards the anisotropic highlight along the strands (KHR_materials_anisotropy, rotated so it runs
// along the card's v; the cards carry real tangents). Brows, lashes and stubble get no anisotropy (no clean direction).
function shading(cls, t, sp) {
  t = t ?? [1, 1, 1];
  const ext = {};
  if (cls === 'cloth') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.3 * (0.02 + 0.3 * x)), sheenRoughnessFactor: 0.85 }; ext.KHR_materials_specular = { specularFactor: 0.12 }; }
  if (cls === 'skin') {
    const sk = hexRaw(sp.colors.skin), dark = 1 - (sk[0] + sk[1] + sk[2]) / 3;
    ext.KHR_materials_sheen = { sheenColorFactor: [0.1 * (0.1 + 0.35 * t[0]), 0.1 * (0.05 + 0.2 * t[1]), 0.1 * (0.04 + 0.15 * t[2])], sheenRoughnessFactor: 0.7 };
    ext.KHR_materials_specular = { specularFactor: 0.2 }; ext.KHR_materials_ior = { ior: 1.4 };
    return { ext, extras: { skin_shading: { scatter: [lerp(0.62, 0.55, dark), lerp(0.38, 0.32, dark), lerp(0.3, 0.24, dark)], wrap: sp.hero ? .14 : .28, translucency: sp.hero ? .087 : lerp(0.12, 0.08, dark) } } };
  }
  if (cls === 'hair') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.4 * (0.05 + 0.4 * x)), sheenRoughnessFactor: 0.5 }; ext.KHR_materials_specular = { specularFactor: 0.12 }; }
  if (cls === 'card') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.01 + 0.08 * x), sheenRoughnessFactor: 0.7 }; ext.KHR_materials_specular = { specularFactor: 0.08 }; ext.KHR_materials_anisotropy = { anisotropyStrength: 0.2, anisotropyRotation: PI / 2 }; }
  // pomade is one of the things that shines: a wet, slick highlight along the comb lines (the same extensions as hair, so the
  // same program states, with more specular and a tighter sheen)
  if (cls === 'pomadecore') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.05 + 0.15 * x), sheenRoughnessFactor: 0.35 }; ext.KHR_materials_specular = { specularFactor: 0.5 }; }
  // (the cards: the gloss comes from the core under them; bright cards read as white flakes on the front of the roll)
  if (cls === 'pomade') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.02 + 0.06 * x), sheenRoughnessFactor: 0.5 }; ext.KHR_materials_specular = { specularFactor: 0.12 }; ext.KHR_materials_anisotropy = { anisotropyStrength: 0.25, anisotropyRotation: PI / 2 }; }
  if (cls === 'fur') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((x) => 0.02 + 0.15 * x), sheenRoughnessFactor: 0.6 }; ext.KHR_materials_specular = { specularFactor: 0.15 }; }
  if (cls === 'leather') ext.KHR_materials_clearcoat = { clearcoatFactor: 0.35, clearcoatRoughnessFactor: 0.38 };
  if (cls === 'eye') { ext.KHR_materials_clearcoat = { clearcoatFactor: 0.28, clearcoatRoughnessFactor: 0.2 }; ext.KHR_materials_ior = { ior: 1.376 }; }
  if (cls === 'enamel') ext.KHR_materials_specular = { specularFactor: 0.6 };
  return { ext };
}
function materials(glb, sp) {
  const c = Object.fromEntries(Object.entries(sp.colors).map(([k, v]) => [k, hex(v)]));
  c.skin = skinOf(sp.colors.skin).map((x) => Math.pow(x, 2.2));
  const d = TEX, P = (n, cls, set, o) => { const sh = shading(cls === 'gloss' && n === 'teeth' ? 'enamel' : cls === 'hair' && n === 'pomade' ? 'pomadecore' : cls, o.tint, sp); return [n, glb.pbr(cls + '_' + n, d, set, { ext: sh.ext, extras: sh.extras, ...o })]; };
  const fab = (k) => (k === 'denim' ? 'fab_denim' : k === 'knit' ? 'fab_knit' : k === 'leather' ? 'fab_leather' : k === 'dirty' ? 'fab_dirty' : 'fab_cloth');
  return Object.fromEntries([
    P('skin', 'skin', 'fab_skin', { tint: c.skin, rough: 1, normal: 0.7 }),
    ...(sp.bottom === 'briefs' ? [P('legs', 'skin', 'fab_hairyleg', { tint: c.skin, rough: 1, normal: 0.7 })] : []),
    P('face', 'skin', 'face_' + sp.name, { rough: 1, normal: 1 }),
    // eyes are wet (the game gives them a glossy clear coat), lashes are hair, teeth and the mouth are their own surfaces
    P('eye', 'eye', 'eye_' + sp.name, { rough: 1, normal: 0.6 }), P('lash', 'fur', 'fab_hair', { tint: c.hair.map((x) => x * 0.35 + 0.004), rough: 1 }),
    P('teeth', 'gloss', 'fab_skin', { tint: sp.hero ? [.53, .49, .42] : [0.78, 0.74, 0.64], rough: 0.62, normal: 0.2 }), P('mouth', 'gloss', 'fab_skin', { tint: [0.2, 0.035, 0.035], rough: 0.75, normal: 0.3 }),
    P('nail', 'skin', 'fab_skin', { tint: c.skin.map((x, i) => x * [1.05, 0.92, 0.92][i] + 0.04), rough: 0.7, normal: 0.3 }),
    P('shirt', sp.shirtFab === 'leather' ? 'leather' : 'cloth', sp.hero ? 'top_'+sp.name : fab(sp.shirtFab ?? 'cloth'), { tint: sp.hero ? [1,1,1] : c.shirt, rough: 1, normal: sp.hero ? .85 : .45 }),
    P('pants', sp.pantsFab === 'leather' ? 'leather' : 'cloth', sp.hero ? 'trouser_'+sp.name : fab(sp.pantsFab ?? 'denim'), { tint: sp.hero ? [1,1,1] : c.pants, rough: 1, normal: sp.hero ? .82 : .5 }),
    P('outer', (sp.outerFab ?? 'leather') === 'leather' ? 'leather' : 'cloth', fab(sp.outerFab ?? 'leather'), { tint: c.outer ?? c.accent, rough: 1, normal: 0.6, doubleSided: true }),
    P('shoe', 'leather', 'fab_leather', { tint: c.shoes, rough: 0.85 }), P('sole', 'cloth', 'fab_leather', { tint: [0.035, 0.035, 0.035], rough: 1 }),
    P('belt', 'leather', 'fab_leather', { tint: c.belt || [0.03, 0.025, 0.02], rough: 0.9 }), P('buckle', 'metal', 'paint_metal', { tint: [0.85, 0.75, 0.45], rough: 0.45 }),
    P('glove', 'leather', 'fab_leather', { tint: c.glove ?? c.accent, rough: 0.7 }),
    P('hair', 'hair', 'fab_hair', { tint: c.hair, rough: 1, normal: 1.2, doubleSided: true }),
    // the pompadour's solid core under its cards: combed grooves in the normal map, a soft pomade sheen (not a clear coat)
    P('pomade', 'hair', 'fab_hair', { tint: c.hair.map((x) => x * 0.85), rough: 0.55, normal: 1.6, doubleSided: true }),
    P('hairCard', 'card', 'hair_card', { tint: c.hair, rough: 1, normal: 0.4, doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.32 }),
    P('pomadeCard', 'pomade', 'hair_card', { tint: c.hair, rough: 0.85, normal: 0.5, doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.32 }),
    ...(sp.hair === 'pompadour' ? [P('pomadeShell', 'pomade', 'pomp_shell', { tint: c.hair, rough: 0.8, normal: 1.1, doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.32 })] : []),
    P('cuff', 'cloth', 'fab_denim', { tint: c.cuff ?? c.pants, rough: 1, normal: 0.6 }), P('stubble', 'fur', 'fab_hair', { tint: c.hair.map((x, i) => x * 0.6 + c.skin[i] * 0.4), rough: 1 }),
    P('hat', sp.hatFab === 'knit' ? 'cloth' : 'cloth', fab(sp.hatFab ?? 'cloth'), { tint: c.hat ?? c.accent, rough: 1 }),
    P('band', 'cloth', 'fab_cloth', { tint: c.band ?? c.accent, rough: 1 }),
    // the heckler cap: red twill with "Dumb" stitched on it, all in its own texture (tools/make-textures.mjs cap_logo)
    // (only in the files that wear it: every listed material and its textures go into each glb)
    ...(sp.hair === 'foamcap' ? [P('capLogo', 'cloth', 'cap_logo', { tint: [1, 1, 1], rough: 1, normal: 0.8 })] : []),
    P('mask', 'cloth', 'fab_cloth', { tint: c.mask ?? c.accent, rough: 1 }), P('pad', 'leather', 'fab_leather', { tint: c.pad ?? c.accent, rough: 0.7 }),
    P('helmet', sp.hair === 'hardhat' ? 'gloss' : 'metal', 'paint_metal', { tint: c.helmet ?? c.hair, rough: sp.hair === 'hardhat' ? 0.35 : 0.5, metal: sp.hair === 'hardhat' ? 0 : 1 }), P('metal', 'metal', 'paint_metal', { tint: c.metal ?? [0.5, 0.52, 0.55], rough: 0.4 }),
    P('shades', 'gloss', 'fab_leather', { tint: sp.name === 'jet' ? [.018,.061,.085] : [0.015, 0.015, 0.02], rough: 0.15, metal: 0 }),
    P('reflect', 'gloss', 'fab_cloth', { tint: [0.7, 0.72, 0.68], rough: 0.4, emissive: [0.22, 0.24, 0.2] }),
    P('glow', 'gloss', null, { tint: [0.1, 0.4, 0.5], rough: 0.2, emissive: c.glow ?? [0.2, 1.4, 1.8] }),
  ]);
}

// ── faces and hands per clip: which expression (weights over time u 0..1 through the clip) and how each hand is held ──
const strike = (peak) => (u) => ss(0, peak, u) * (1 - 0.55 * ss(0.72, 1, u)); // build to the blow, ease off on recovery
const hitEnv = (u) => ss(0, 0.12, u) * (1 - 0.6 * ss(0.45, 1, u));
const CLIP_FACE = {
  headbutt: (u) => [['effort', strike(.42)(u)]], lariat: (u) => [['shout', strike(.22)(u)]],
  run: () => [['effort', 0.4]], jump: (u) => [['effort', 0.6 * Math.sin(u * PI)]],
  backfist: (u) => [['snarl', strike(.24)(u)]],
  launcher: (u) => [['shout', strike(.39)(u)]], hammer: (u) => [['effort', strike(.48)(u)]],
  dashkick: (u) => [['snarl', strike(.22)(u)]], stomp: (u) => [['effort', strike(.36)(u)]],
  punch1: (u) => [['snarl', strike(0.35)(u)]], punch2: (u) => [['snarl', strike(0.38)(u)]], kick: (u) => [['snarl', strike(0.38)(u)]],
  stab: (u) => [['snarl', strike(0.4)(u)]], knee: (u) => [['snarl', strike(0.32)(u)]],
  finisher: (u) => [['shout', strike(0.45)(u)]], haymaker: (u) => [['effort', ss(0, 0.3, u) * (1 - ss(0.38, 0.44, u))], ['shout', ss(0.38, 0.46, u) * (1 - 0.7 * ss(0.6, 1, u))]], jumpkick: (u) => [['shout', strike(0.25)(u)]], dropkick: (u) => [['effort', S(PI*u)]], swing: (u) => [['shout', strike(0.45)(u)]],
  slam: (u) => [['effort', ss(0, 0.4, u) * (1 - ss(0.45, 0.6, u))], ['shout', ss(0.45, 0.62, u) * (1 - 0.6 * ss(0.8, 1, u))]],
  spin: (u) => [['shout', strike(0.2)(u)]], throw: (u) => [['effort', ss(0, 0.3, u) * (1 - ss(0.35, 0.5, u))], ['shout', ss(0.35, 0.55, u) * (1 - 0.6 * ss(0.8, 1, u))]],
  grab: () => [['effort', 0.7]], pickup: (u) => [['effort', 0.5 * Math.sin(u * PI)]], getup: (u) => [['effort', 0.8 * Math.sin(u * PI * 0.9)]], getup_prone: (u) => [['effort', 0.8 * Math.sin(u * PI * 0.9)]],
  hit: (u) => [['wince', hitEnv(u)]], hit_gut: (u) => [['wince', hitEnv(u)], ['grimace', 0.4 * hitEnv(u)]], hit_hard: (u) => [['wince', hitEnv(u)], ['grimace', 0.3 * hitEnv(u)]],
  knockdown: (u) => [['wince', ss(0, 0.1, u) * (1 - ss(0.4, 0.7, u))], ['ko', ss(0.45, 0.85, u)]],
  down: () => [['ko', 1]], dead: () => [['dead', 1]], grabbed: () => [['grimace', 0.85]], thrown: () => [['wince', 0.7], ['grimace', 0.4]],
  react_fear: (u) => [['fear', ss(0, 0.08, u) * (1 - 0.3 * ss(0.75, 1, u))]], react_rage: (u) => [['anger', ss(0, 0.08, u) * (1 - 0.3 * ss(0.75, 1, u))]], react_bliss: (u) => [['bliss', ss(0, 0.1, u) * (1 - 0.3 * ss(0.8, 1, u))]],
  flash: (u) => [['bliss', ss(0.3, 0.5, u) * (1 - ss(0.85, 1, u))]], lurch: () => [['grin', 0.35]],
  comb: (u) => [['grin', ss(0.05, 0.2, u) * (1 - ss(0.88, 1, u))]], shoulder: () => [['effort', 0.85]], flick: (u) => [['snarl', strike(0.6)(u)]],
  thumbsup: (u) => [['grin', ss(0.04, 0.18, u) * (1 - ss(0.86, 1, u))]], thump: (u) => [['effort', ss(0, 0.3, u) * (1 - ss(0.55, 0.62, u))], ['shout', ss(0.55, 0.62, u) * (1 - ss(0.7, 0.95, u))]],
  taunt: (u) => [['grin', ss(0.05, 0.25, u) * (1 - ss(0.85, 1, u))]], block: () => [['wince', 0.35], ['effort', 0.3]],
};
// hand holds: [knuckle curl, middle curl, thumb across (0 open .. 1 over the fingers)]
const THUMB_UP = [1.55, 1.8, 0, [-1.05, 0.0, 0.3]]; // fingers curled tight, the thumb raised off them
const FIST = [1.5, 1.75, 1], LOOSE = [0.55, 0.75, 0.5], OPEN = [0.08, 0.12, 0], GRIP = [0.95, 1.1, 0.65], CLAW = [0.55, 1.0, 0.3];
const both = (h) => () => ({ L: h, R: h });
const CLIP_HANDS = {
  walk: both(LOOSE), hit_hard: both(OPEN), knockdown: (u) => ({ L: u < 0.3 ? CLAW : LOOSE, R: u < 0.3 ? CLAW : LOOSE }), down: both(LOOSE), dead: both(LOOSE),
  getup: (u) => ({ L: u < 0.6 ? OPEN : FIST, R: u < 0.6 ? OPEN : FIST }), getup_prone: (u) => ({ L: u < 0.6 ? OPEN : FIST, R: u < 0.6 ? OPEN : FIST }), grab: both(GRIP), knee: both(GRIP), throw: (u) => ({ L: u < 0.45 ? GRIP : OPEN, R: u < 0.45 ? GRIP : OPEN }),
  grabbed: both(CLAW), thrown: both(OPEN), spin: both(OPEN), pickup: (u) => ({ L: LOOSE, R: u < 0.15 ? OPEN : GRIP }), jump: both(LOOSE),
  taunt: (u) => { const t = u * 1.4, b = t > 0.6 && t < 1.15 ? 0.5 + 0.5 * Math.cos(((t - 0.66) / 0.14) * PI) : 0; return { L: OPEN, R: t < 0.55 ? OPEN : [lerp(0.1, 1.3, b), lerp(0.1, 1.5, b), 0.2] }; },
  hit: both(LOOSE), hit_gut: both(LOOSE),
  comb: () => ({ L: LOOSE, R: GRIP }), flick: (u) => ({ L: u < 0.55 ? GRIP : FIST, R: u < 0.55 ? GRIP : FIST }),
  react_fear: both(OPEN), react_rage: both(FIST), react_bliss: both(LOOSE),
  thumbsup: (u) => ({ L: FIST, R: u > 0.1 && u < 0.85 ? THUMB_UP : FIST }), thump: both(FIST),
};
/** the face and hand bones of one sampled pose: rotations (radians) and offsets in head units (scaled by R in emit) */
function faceHands(name, u, hero) {
  const out = {};
  for (const [ex, w] of (CLIP_FACE[name] ?? (() => []))(u)) {
    for (const [b, v] of Object.entries(EXPRESSIONS[ex])) {
      if (b !== 'Jaw') continue; // the rest of the face is morph targets the game drives by name; the Jaw bone opens the mouth
      const o = (out[b] ||= { r: [0, 0, 0], p: [0, 0, 0] });
      for (let i = 0; i < 3; i++) { o.r[i] += (v.r?.[i] ?? 0) * w; o.p[i] += (v.p?.[i] ?? 0) * w; }
    }
  }
  const hands = (CLIP_HANDS[name] ?? both(FIST))(u);
  for (const [sd, sx] of [['L', 1], ['R', -1]]) {
    const [c1, c2, th, tr] = hands[sd];
    // Fold the fingertips into the palm as the grip closes. Keep the
    // pickup and open poses on the shared rig at their authored angles.
    const closed = hero ? ss(1.1, 1.75, c2) : 0;
    // A quarter turn at the knuckles leaves the middle joints outside
    // the palm. Oppose the thumb across them instead of turning the tip
    // back toward the wrist. Mirror the flexion about the hand plane.
    out['Fing' + sd + '1'] = { r: [0, 0, -sx * (c1+.09*closed)] };
    out['Fing' + sd + '2'] = { r: [0, 0, -sx * (c2-.21*closed)] };
    out['Thumb' + sd] = { r: tr ? [tr[0], sx * tr[1], sx * tr[2]] : [
      lerp(lerp(-.45,.55,th),.595,closed),
      sx * lerp(.85*th,-.035,closed),
      -sx * lerp(lerp(-.35,.95,th),.665,closed)
    ] };
  }
  return out;
}

// The travel distance of a planted foot fixes the duration of one
// stride at full stick. Other clips keep the gameplay event timings.
const stride = {
  sidestep: { step: .20, contact: .30, lift: .105 },
  shuffle: { step: .144, contact: .62, lift: .048 },
  walk: { step: .358, contact: .54, lift: .077 },
  run: { step: .406, contact: .36, lift: .215 },
};
const travelSpeed = {
  rook:3.5, mika:3.9, jet:3.6, dolly:3,
  thug:2, thrower:2.3, runner:2.6, punk:2.4, knifer:2.3, bruiser:1.9, guard:1.8,
  foreman:1.9, matron:2.5, ringmaster:2.6, colossus:2.2, arthur:2.7, heckler:2,
};

// Place the sole in character space, then solve in the rotating pelvis
// frame. In particular, hip yaw in a cross must not drag the rear shoe
// across the street. The toe and heel roll about the bottom of the sole.
function legTo(sp, p, side, s, z, lift, toe, spread, yaw, highKick = false) {
  const pelvis = quat(p.Hips.r);
  const hw = sp.hw ?? .10;
  const height = .044*C(toe) + (toe > 0 ? .195 : -.086)*S(toe) + lift;
  const target = [s*(hw+spread),height,z];
  // Longer legs move the bind pelvis as well as both segments.
  const ll = sp.legLen ?? 1;
  const local = qrot3(qconj(pelvis),sub(target,add([0,.97*ll+.03*(1-ll),0],p.Hips.p)));
  const [dx,dy,dz] = sub(local,[s*hw,-.06,0]);
  const d = Math.min(.8695,Math.hypot(dx,dy,dz)/ll);
  const knee = Math.acos((d*d-.44*.44-.43*.43)/(2*.44*.43));
  const bend = Math.atan2(.43*S(knee),.44+.43*C(knee));
  if (highKick) {
    // Pitch towards the target before opening the hip. Solving roll from
    // the vertical drop would flip the knee sideways at hip height.
    const pitch = -Math.atan2(dz,-dy);
    const roll = Math.atan2(dx,Math.hypot(dy,dz));
    const upper = qmul(quat([pitch,0,0]),quat([-bend,0,roll]));
    const shin = qmul(qmul(pelvis,upper),quat([knee,0,0]));
    p['UpperLeg'+side] = {q:upper};
    p['LowerLeg'+side] = {r:[knee,0,0]};
    p['Foot'+side] = {q:qmul(qconj(shin),quat([toe,yaw,0]))};
    return;
  }
  const thigh = -Math.atan2(dz,Math.hypot(dx,dy))-bend;
  const roll = Math.atan2(dx,-dy);
  p['UpperLeg'+side] = {r:[thigh,0,roll]};
  p['LowerLeg'+side] = {r:[knee,0,0]};
  const shin = qmul(pelvis,quat([thigh+knee,0,roll]));
  p['Foot'+side] = {q:qmul(qconj(shin),quat([toe,yaw,0]))};
}

function travelPose(sp, p, u, gait) {
  const { step, contact, lift } = stride[gait];
  const run = gait === 'run', shuffle = gait === 'shuffle';
  const lateral = gait === 'sidestep';
  // Settle onto the loaded foot, then extend through push-off.
  // The walk has a brief double support, the run a flight phase.
  const dy = shuffle ? -styles[sp.name][0]-.009*C(4*PI*u) : run ? -.118-.035*C(4*PI*(u-.115)) : -.084-.021*C(4*PI*(u-.025));
  const load = S(2*PI*(u + (run ? .078 : 0)));
  p.Hips = {p:[(run ? .022 : .034)*load,dy,0],r:[0,shuffle ? -.046 : -.115*C(2*PI*u),.037*load]};
  if (lateral) {
    // Drive from the trailing leg, keeping the shoulders in guard.
    // The forward stagger leaves room for both knees on the catch.
    const load = C(2*PI*(u-.15));
    p.Hips = {p:[.028*load,-.143-.025*C(4*PI*(u-.13)),0],r:[0,-.045,.044*load]};
  }
  for (const [side,s] of [['L',1],['R',-1]]) {
    const f = (u+(s < 0 ? .5 : 0))%1;
    let z, toe, height;
    if (f < contact) {
      const q = f/contact;
      z = step*(1-2*q);
      toe = -.155*(1-ss(0,.22,q))+.39*ss(.66,1,q);
      height = 0;
    } else {
      const q = (f-contact)/(1-contact);
      // Match the ground velocity at both ends. Tuck the shoe behind
      // the hip before the knee leads it forward into the next step.
      z = step*(2*ss(0,1,q)-1) - 2*step*(1-contact)/contact*q*(1-q)*(1-2*q);
      toe = .39 + (run ? .49 : .11)*S(PI*q) - .545*ss(.28,.88,q);
      height = lift*S(PI*q)*(1+.24*C(PI*q))*(run ? .72 : .84);
    }
    if (lateral) {
      // In this cycle the travel axis is the character's local X.
      // Keep both soles level through the lateral push and landing.
      legTo(sp,p,side,s,s*.174,height,.23*S(PI*ss(contact,1,f)),.16+s*z,s*.072);
      continue;
    }
    // Rotating the sole around the ankle would drag its contact patch.
    // Offset the ankle along the turned-out shoe about heel, then toe.
    if (shuffle) {
      // Keep the lead foot ahead and the knees apart while advancing
      // in guard. Neither foot crosses the other on the short step.
      z += s*.16;
      toe *= .40;
    }
    const yaw = s*.072;
    const roll = .044*S(toe) + (toe > 0 ? .195 : -.086)*(1-C(toe));
    legTo(sp,p,side,s,z+roll*C(yaw),height,toe,(shuffle ? .061 : .027)+s*roll*S(yaw),yaw);
  }
}

// Author the four playable guards in the bind rig. For a standing guard,
// solve both legs to resting ankles as the centre of mass shifts. For the
// travelling guards retain the authored stride and wind the rib cage against it.
const styles = {
  // hip drop, front and rear reach, forearm offset, spine, shoulder turn
  punk: [.118,.259,.231,.155,.234,.46],
  knifer: [.108,.228,.271,.12,.19,.43],
  bruiser: [.103,.194,.204,-.06,.27,.23],
  guard: [.084,.192,.239,.045,.19,.24],
  heckler: [.111,.221,.239,.081,.215,.38],
  foreman: [.096,.206,.243,-.04,.21,.25],
  matron: [.086,.252,.241,.12,.149,.31],
  ringmaster: [.093,.215,.222,.15,.157,.38],
  colossus: [.099,.185,.218,-.08,.264,.19],
  arthur: [.092,.225,.264,.061,.189,.34],
  thug: [.103,.232,.251,.03,.208,.32],
  thrower: [.075,.202,.223,.10,.155,.29],
  runner: [.121,.285,.269,.14,.232,.48],
  rook:  [.104, .265, .29, .02, .255, .37],
  mika:  [.078, .237, .205, .13, .164, .365],
  jet:   [.133, .315, .295, .27, .29, .54],
  dolly: [.127, .235, .26, -.06, .225, .28],
};
// The three attacks have different active windows in sim.c. Measure the
// arcs in ticks to keep a key on each contact even in the short dash.
function kickPose(sp, p, name, f, recovery = false) {
  const dash = name === 'dashkick', stomp = name === 'stomp';
  const [drop, lead, trail] = styles[sp.name];
  const chamber = dash ? 2.35 : stomp ? 6 : 9;
  const first = dash ? 5 : stomp ? 10 : 14;
  const last = dash ? 18 : stomp ? 16 : 23;
  const end = dash ? 34 : stomp ? 30 : 33;
  const retract = end - 6;
  const up = ss(0,chamber,f) * ss(end,retract,f);
  // Carry the heel through the hit window, then fold the knee along
  // a shorter path. Jet flicks up, Mika cuts down, Rook pushes through.
  const standing = name === 'kick' && sp.name !== 'dolly';
  const jet = sp.name === 'jet', mika = sp.name === 'mika';
  // On the running kick carry momentum through the torso and ankle.
  // Jet rises through contact. Dolly drives down with her body weight.
  const travel = dash ? ss(first-2,last+2,f) : 0;
  const carry = travel*ss(retract,last,f);
  const follow = standing ? ss(first-2,last+2,f) : 0;
  const sweep = standing ? (jet ? -.09 : mika ? .10 : .07)*(1-2*follow) : 0;
  const drive = standing
    ? ss(chamber,first+(jet ? 1 : mika ? 1.5 : 2),f)*ss(retract,recovery ? 18 : last-(mika ? 1.8 : 1),f)
    // Open the knee while the thigh is still rising. Waiting until tick
    // three leaves just two frames for the entire lower leg to swing out.
    : (dash ? Math.min(1,(f/first)**2.3) : ss(chamber,first,f))*ss(retract,last,f);
  const recoil = follow*(up-drive);
  const reach = (jet ? .04 : mika ? .06 : .09)*follow*drive;
  const pivot = ss(0,first,f) * ss(end,last,f);
  const arc = dash ? ss(3,10,f)*ss(19,10,f) : 0;
  const sink = dash ? gauss(f-21,3) : stomp ? gauss(f-12,4) : gauss(f-5,3);
  const thrust = stomp ? .15 : dash ? .17 : .24;
  const tilt = stomp ? .26 : sp.name === 'jet' ? -.48 : -.35;
  const yaw = .31*pivot + 1.3*reach - .09*recoil + .16*carry;
  const guard = recovery && p.Hips;
  p.Hips = {p:[.09*up, -drop + .048*up + .14*arc - .086*sink, thrust*pivot + .58*reach - .04*recoil + .076*carry],
    r:[0,yaw,-.048*up]};
  if (recovery) {
    // Blend the pelvis before solving the feet. Blending the solved
    // joints sends the returning toe through the street.
    for (const key of ['p','r'])
      p.Hips[key] = p.Hips[key].map((x,i)=>lerp(x,guard[key][i],ss(21,end,f)));
  }
  // The dash travels 75 mm per tick until tick 17. Push off the street,
  // fold the support leg in flight, then absorb the landing on that leg.
  const support = dash ? lead + (.375*ss(6,18,f) - .075*Math.min(f,5))/sp.scale : lead;
  legTo(sp,p,'L',1,support,.28*arc,.39*arc,.061,.09+.37*pivot);
  const high = sp.name === 'jet' ? 1.12 : sp.name === 'mika' ? 1.02 : .92;
  const gather = dash ? ss(0,1.7,f)*ss(end,retract,f) : up;
  const z = lerp(-trail,.27,gather) + (stomp ? .39 : .84)*drive + reach - .08*recoil;
  const dashHeight = jet ? .81+.22*travel : mika ? 1.02-.23*travel :
    sp.name==='dolly' ? .92-.18*travel : .88+.115*arc-.078*travel;
  const lift = .49*up + ((stomp ? .18 : dash ? dashHeight : high + sweep) - .49)*drive + .075*recoil;
  const toe = lerp(.32,stomp ? .05 : -1.23,drive)*up - .18*carry;
  legTo(sp,p,'R',-1,z,lift,toe,.061,-.39*(1-up),true);
  if (recovery) return;
  // Oppose the pelvis with the rib cage. Keep the eyes on the target.
  const lean = .16 - .24*up + tilt*drive + .23*sink + .84*reach + .09*recoil + .118*carry;
  p.Spine = {r:[.64*lean,-.51*yaw,.09*up]};
  p.Chest = {r:[.36*lean,-.84*yaw,.07*up]};
  p.Neck = {r:[.09,.14*yaw,0]};
  p.Head = {r:[-.87*lean+.44*(stomp ? up : 0),.21*yaw,-.1*up]};
  p.UpperArmL = {r:[-.55-.39*up,-.15,.32+.14*up]};
  p.LowerArmL = {r:[-2.15+.47*up,0,.16*up]};
  // Let the counterbalancing elbow trail the pelvis back to guard.
  const swing = standing ? ss(5,19,f)*ss(end,20,f) : carry;
  p.UpperArmR = {r:[-.75+1.26*pivot+.34*swing-.27*recoil,.15,-.25-.6*up+.19*swing]};
  p.LowerArmR = {r:[-2.25+1.54*pivot-.38*swing-.31*recoil,0,0]};
}

// Finish either airborne strike at the contact pose on tick four of land.
// A short descent leaves time to push with the front foot only. Keep
// the rear shoe underneath the hips to absorb the weight on touchdown.
function aerialPose(sp, p, name, f) {
  const [drop,lead,trail,reach,lean,turn] = styles[sp.name];
  const agile = sp.name === 'mika' || sp.name === 'jet';
  const kick = name === 'jumpkick', landing = name === 'land';
  const spring = ss(0,8,f), tuck = ss(4,22,f)*ss(45,28,f);
  const retract = name === 'airreturn', short = name === 'dropkick';
  const jab = short ? ss(0,3.6,f)*ss(8,4,f) : 0;
  const drive = kick ? Math.min(1,f*.212) : retract ? ss(7,0,f) : 0;
  const follow = kick ? ss(4,32,f) : retract ? .75*drive : 0;
  // Jet lifts the heel through the arc. Mika drives high then cuts
  // downward, while Dolly keeps both hands forward to brace her landing.
  const jet = sp.name === 'jet', mika = sp.name === 'mika';
  const heel = jet ? -.074*drive+.185*follow : mika ? .074*drive-.135*follow : 0;
  const guard = sp.name === 'dolly' ? drive : 0;
  const sink = landing ? ss(4,8,f)*ss(19,8,f) : 0;
  const brace = landing ? ss(0,4,f) : 0;
  const air = landing ? 1-brace : short ? .58*ss(8,0,f) : retract ? ss(7,1,f) : kick ? 1 : spring;
  const fold = kick ? 1 : landing ? air*.42 : retract ? air : short ? .43*jab : tuck;
  const leanIn = lean + (agile ? .49 : .57)*sink + .11*fold - (agile ? .99 : .85)*drive + .17*follow - .39*jab;
  const yaw = -.12*turn + .32*drive - .18*fold - .18*jab;
  const dropY = landing ? drop + (agile ? .175 : .215)*sink : drop*(1-air)+.045*fold;
  p.Hips = {p:[.023*fold,-dropY,.056*sink+.095*drive+.087*jab],r:[0,yaw,-.072*fold]};
  const zL = lerp(lead,.38,fold) - .71*drive + .18*follow + .54*jab;
  const zR = lerp(-trail,-.29,air) + .14*fold + 1.17*drive;
  const rise = landing ? .08*air : .055*air;
  legTo(sp,p,'L',1,zL,rise+.44*fold-.13*drive+.09*follow+.24*jab,.32*air-.72*jab,.061,.09+.16*air,short);
  legTo(sp,p,'R',-1,zR,rise+.24*fold+.53*drive-.135*follow+heel,.48*air-1.68*drive,.061,-.39*(1-air),true);
  // The front arm leads takeoff, then guards the face as the rear arm
  // swings back. Allow the ribs to follow the hips down after impact.
  const lag = landing ? ss(4,10,f)*ss(19,10,f) : 0;
  p.Spine = {r:[.66*leanIn,-turn*.46-.40*yaw,.075*fold]};
  p.Chest = {r:[.34*leanIn+.095*lag,-turn*.41-.62*yaw,.045*fold]};
  p.Neck = {r:[.18,.42*turn,0]};
  p.Head = {r:[-.86*leanIn-.1+.14*fold,.52*turn,-.09*fold]};
  p.UpperArmL = {r:[-.588-reach-.58*air+.61*drive+.14*lag,-.095,.28+.28*fold+.22*lag]};
  p.LowerArmL = {r:[-2.27+1.4*reach+1.16*air-.49*fold,0,.21]};
  p.UpperArmR = {r:[-.57+.76*air+.51*drive-.38*follow+.94*lag-.79*jab-1.31*guard,.095,-.28-.44*fold-.37*lag+.25*guard]};
  p.LowerArmR = {r:[-2.32+1.44*air+1.03*lag-.53*guard,0,-.21]};
}

// The street clear-out is active on ticks 9..33. Step under the centre
// of mass, turn on one forefoot, then catch the weight on the rear leg.
function spinPose(sp, p, f) {
  const [drop,lead,trail,,lean,turn] = styles[sp.name];
  const agile = sp.name === 'mika', low = sp.name === 'jet';
  const load = ss(0,6,f)*ss(13,6,f), catchStep = ss(26,33,f)*ss(42,33,f);
  const step = ss(0,7,f)*ss(42,34,f), up = ss(6,12,f)*ss(33,26,f);
  // Ramp in and out over four ticks. A constant middle speed keeps
  // linear interpolation of the planted toe close to its circular arc.
  const t = Math.max(0,Math.min(25,f-7));
  const arc = t < 4 ? t*t/8 : t > 21 ? 21-(25-t)**2/8 : t-2;
  const angle = 2*PI*arc/21;
  const yaw = angle - .12*turn - .32*load + .24*catchStep;
  const roll = (agile ? .16 : .105)*S(angle+.5)*up;
  const toe = (agile ? .41 : .26)*up;
  const hw = sp.hw ?? .10;
  // Keep the front toe fixed through the rotation. Offset the pelvis
  // by the same amount as the ankle to preserve the knee bend.
  const shoe = qrot3(quat([toe,angle,0]),[0,-.044,.195]);
  const x = lerp(hw+.061,.085-shoe[0],step);
  const z = lerp(lead,.225-shoe[2],step);
  const centre = qrot3(quat([0,angle,0]),[.074,0,.035]);
  const hip = [(x-centre[0])*up,-drop-.09*load-.115*catchStep+.046*up,(z-centre[2])*up];
  p.Hips = {p:hip,r:[0,yaw,0]};
  const skip = ss(0,3,f)*ss(7,3,f)+ss(34,38,f)*ss(42,38,f);
  legTo(sp,p,'L',1,z,.066*skip,toe,x-hw,angle+.09*(1-step));
  const back = qrot3(quat([0,angle,0]),[-.18,0,agile ? .065 : -.21]);
  const rear = add(hip,back);
  legTo(sp,p,'R',-1,lerp(-trail,rear[2],up),(agile ? .38 : low ? .24 : .18)*up,
    .58*up,lerp(.061,-rear[0]-hw,up),angle-.39);
  const curl = lean+.28*load+.32*catchStep+.07*up;
  const twist = -turn-.62*load+.78*ss(7,15,f)*ss(29,19,f)+.54*catchStep;
  p.Spine = {r:[.64*curl,.48*twist,roll]};
  p.Chest = {r:[.36*curl,.52*twist,roll*.46]};
  // Spot the exit before the shoulders unwind.
  const look = .92*ss(12,21,f)*ss(33,21,f)-.48*ss(6,10,f)*ss(18,10,f);
  p.Neck = {r:[.17,-.4*twist+.39*look,0]};
  p.Head = {r:[-curl-.11,-.6*twist+.61*look,-roll]};
  for (const [side,s] of [['L',1],['R',-1]]) {
    const leadArm = s < 0;
    const sweep = leadArm ? ss(4,10,f)*ss(37,30,f) : ss(8,15,f)*ss(39,32,f);
    const extend = leadArm ? sweep : sweep*(low ? .58 : .81);
    const height = (low ? 1.28 : 1.48) + s*(.19*C(angle)+.12);
    p['UpperArm'+side] = {r:[lerp(-.68-.32*load,-.29,extend),-s*.13,s*lerp(.28,height,sweep)]};
    p['LowerArm'+side] = {r:[lerp(-2.24+s*.1,-.15,extend),0,s*.18*(1-extend)]};
    p['Hand'+side] = {r:[.04,-s*(.27+.79*sweep),-s*.1]};
  }
}

// The simulation has turned the body to face the new opponent. Sweep
// the lead elbow across first and let the knuckles overtake it on tick 5.
function backfistPose(sp,p,f) {
  const [drop,lead,trail] = styles[sp.name];
  const hit = ss(1,5,f)*ss(21,12,f), sweep = ss(2,12,f)*ss(24,14,f);
  const coil = ss(0,2,f)*ss(5,2,f), twist = .54*coil-.45*hit-.23*sweep;
  const front = ss(0,6,f), back = ss(6,11,f);
  const step = v => .025*(11*v-Math.min(f,11))/sp.scale;
  p.Hips = {p:[.05*hit,-drop-.095*hit,.04*hit],r:[0,twist*.28,0]};
  legTo(sp,p,'L',1,lead+step(front),.29*front*(1-front),0,.061,.09);
  legTo(sp,p,'R',-1,-trail+step(back),.35*back*(1-back),0,.061,-.39);
  p.Spine = {r:[.12+.12*hit,.31*twist,0]};
  p.Chest = {r:[.06,.41*twist,.1*hit]};
  p.Head = {r:[-.14,-.86*twist,0]};
  p.UpperArmL = {r:[-.69-1.13*hit-.54*coil,-.75*coil+.91*sweep,.29-.14*hit]};
  p.LowerArmL = {r:[-2.12+1.94*hit,-.43*hit,.17*coil]};
  p.HandL = {r:[0,-.76*hit,0]};
  p.UpperArmR = {r:[-.72+.36*sweep,.19,-.34-.22*hit]};
  p.LowerArmR = {r:[-2.23+.57*hit,0,0]};
}

// Two punches into kick uses its own 38-tick rising arc. Catch the
// weight on the lead foot, then bring it underneath the hips again
// after the kicking foot has landed. A_LAUNCH advances 1/60 m per tick.
function launcherPose(sp,p,f) {
  const [drop,lead,trail] = styles[sp.name];
  const load = gauss(f-4,3), up = ss(2,9,f)*ss(30,23,f);
  const drive = ss(7,12,f)*ss(25,20,f), rise = ss(12,19,f);
  const transfer = ss(29,37,f), arc = 4*transfer*(1-transfer);
  const plant = (19*transfer-Math.min(f,19))/(60*sp.scale);
  const height = sp.name === 'jet' ? 1.57 : sp.name === 'mika' ? 1.49 : 1.33;
  const lean = .18+.24*load-.21*up-.43*drive;
  p.Hips = {p:[.085*up,-drop-.094*load-.071*up-.056*arc,.11*drive-.053*up],
    r:[0,.38*drive-.16*load,-.092*up]};
  legTo(sp,p,'L',1,lead+plant,.101*arc,.18*arc,.061,.09+.38*drive);
  const foot = lerp(-trail,.24,up)+(.86-.21*rise)*drive;
  const fold = ss(20,24,f)*ss(30,24,f);
  legTo(sp,p,'R',-1,foot,.46*up+(.38+(height-.84)*rise)*drive-.21*fold,
    .38*up-1.59*drive,.061,-.39*(1-up),true);
  p.Spine = {r:[.68*lean,-.24*drive,.078*up]};
  p.Chest = {r:[.32*lean,-.35*drive,.12*up]};
  p.Head = {r:[-.85*lean-.13*rise*drive,.21*drive,-.11*up]};
  p.UpperArmL = {r:[-.69-.29*up,-.19,.32+.21*up]};
  p.LowerArmL = {r:[-2.05+.54*up,0,.17]};
  p.UpperArmR = {r:[-.74+1.51*drive,.21,-.28-.61*up]};
  p.LowerArmR = {r:[-2.14+1.42*drive,0,0]};
}

// Third punch. Drive out of a crouch through the active window,
// then bring the elbow down before releasing the weight shift.
function finishPose(sp,p,f) {
  const [drop,lead,trail] = styles[sp.name];
  const hammer = sp.name === 'dolly';
  const wind = ss(0,13,f)*ss(21,13,f), hit = ss(13,20,f)*ss(40,28,f);
  const follow = ss(20,27,f)*ss(38,28,f);
  const lean = .17+(hammer ? -.46 : .41)*wind+(hammer ? .61 : -.03)*hit+(hammer ? .12 : -.11)*follow;
  const turn = hammer ? 0 : -.54*wind+.48*hit+.19*follow;
  p.Hips = {p:[.057*hit,-drop-(hammer ? .018 : .145)*wind-(hammer ? .143 : .039)*hit,.123*hit-.06*wind],
    r:[0,.29*turn,.025*hit]};
  legTo(sp,p,'L',1,lead,0,0,.061,.09);
  legTo(sp,p,'R',-1,-trail,0,0,.061,-.39);
  p.Spine = {r:[.64*lean,.3*turn,0]};
  p.Chest = {r:[.36*lean,.41*turn,-.12*turn]};
  p.Head = {r:[-.8*lean,-.87*turn,0]};
  if (hammer) {
    for (const [side,s] of [['L',1],['R',-1]]) {
      p['UpperArm'+side] = {r:[-.73-1.98*wind-1.24*hit+.38*follow,-s*.25,s*(.28-.33*hit)]};
      p['LowerArm'+side] = {r:[-2.09+1.27*wind+1.78*hit,0,0]};
    }
  } else {
    p.UpperArmR = {r:[-.7+.93*wind-.94*hit-.29*follow,.32*hit,-.29-.28*wind]};
    p.LowerArmR = {r:[-2.15+.73*wind+1.55*hit,0,0]};
    p.UpperArmL = {r:[-.74-.41*wind+.49*hit,-.16,.31+.21*hit]};
    p.LowerArmL = {r:[-2.17+.56*hit,0,0]};
  }
}

// Keep the same split stance through the collar hold, knee and hoist.
// The hands follow the opponent at runtime. Drive the lift from the legs
// before the grip releases on tick 15, then absorb the forward swing.
function grapplePose(sp,p,name,f) {
  const [drop,lead,trail] = styles[sp.name];
  const depth = Math.max(drop,.12);
  let x=0, y=-depth, z=0, yaw=0, lift=0, drive=0;
  if (name === 'knee') {
    lift = ss(0,6,f)*ss(26,15,f);
    drive = ss(3,9,f)*ss(22,13,f);
    x = .093*lift;
    y += (.05+Math.max(0,1.03-sp.scale)*.44)*drive-.038*gauss(f-4,2)-.041*gauss(f-23,3);
    z = .097*drive;
    yaw = .16*drive;
  } else if (name === 'throw') {
    const squat = ss(0,5,f)*ss(14,5,f);
    const press = ss(5,15,f)*ss(23,15,f);
    const catchWeight = ss(15,23,f)*ss(42,27,f);
    x = .04*catchWeight;
    y += -.084*squat + .042*press - .098*catchWeight;
    z = .036*squat - .031*press + .11*catchWeight;
    yaw = -.14*catchWeight;
    p.Head = {r:[-.13*press-.42*catchWeight,.14*catchWeight,0]};
  }
  p.Hips = {p:[x,y,z],r:[0,yaw,0]};
  legTo(sp,p,'L',1,lead,0,0,.061,.09);
  // Fold the heel under the raised knee. Keep the shin out of the
  // other leg's plane and land at the original rear footprint.
  legTo(sp,p,'R',-1,-trail+.12*lift+(.355+trail)*drive,
    .18*lift+.39*drive,.29*lift+.33*drive,.061+.048*lift,-.39+.32*lift);
}

// Dolly loads the rear leg, drives from the hips and follows through
// with the neck. Keep the feet at the guard marks throughout the hit.
function dollyPose(sp,p,name,f) {
  const [drop,lead,trail] = styles.dolly;
  if (name === 'headbutt') {
    const load = ss(0,8,f)*ss(14,8,f);
    const drive = ss(7,15,f)*ss(33,21,f);
    const follow = ss(13,22,f)*ss(31,22,f);
    const lean = .18-.52*load+.51*drive+.18*follow;
    p.Hips = {p:[.045*drive-.04*load,-drop-.055*load-.068*drive-.044*follow,.137*drive-.082*load],r:[0,.08*drive,0]};
    legTo(sp,p,'L',1,lead,0,0,.061,.09);
    legTo(sp,p,'R',-1,-trail,0,0,.061,-.39);
    p.Spine = {r:[.58*lean,0,0]};
    p.Chest = {r:[.42*lean,-.09*drive,.06*follow]};
    p.Head = {r:[-.16-.12*load+.45*ss(10,16,f)*ss(26,16,f)-.19*follow,0,0]};
    for (const [sd,s] of [['L',1],['R',-1]]) {
      p['UpperArm'+sd] = {r:[-.65-.32*load+.54*drive+.15*s*follow,-s*.16,s*(.38+.19*drive)]};
      p['LowerArm'+sd] = {r:[-2+.64*drive+.24*follow,0,s*.16]};
    }
    return;
  }
  // sim.c carries the root for 32 ticks. Alternate support every
  // eight ticks, then set the rear boot back under the guard.
  const rate = 3.4/60/sp.scale, travel = rate*Math.min(32,f);
  const hit = ss(0,9,f)*ss(42,33,f), stride = S(PI*f/8);
  p.Hips = {p:[-.032*stride*hit,-drop-.044*hit+.027*stride*stride*hit,0],r:[0,-.12*hit,0]};
  for (const [sd,s,start,offset] of [['L',1,lead,8],['R',-1,-trail,0]]) {
    let z=start, lift=0;
    for (let a=offset; a<=32; a+=16) {
      const u=ss(a,a+8,f);
      z+=(Math.min(a+8,32)*rate+start-z)*u;
      lift+=.145*4*u*(1-u);
    }
    // Right foot lands ahead on its two running steps.
    if (sd==='R') z+=(lead+trail)*(ss(0,8,f)-ss(32,40,f));
    legTo(sp,p,sd,s,z-travel,lift,1.6*lift,.061,s>0?.09:-.39+.29*hit);
  }
  p.Spine = {r:[.12+.17*hit,-.24*hit,0]};
  p.Chest = {r:[.06+.025*stride*hit,-.43*hit,.045*hit]};
  p.Head = {r:[-.16-.14*hit,.72*hit,0]};
  p.UpperArmR = {r:[-.65-.96*hit,.48*hit,-.38+.24*hit]};
  p.LowerArmR = {r:[-2+1.83*hit,0,0]};
  p.UpperArmL = {r:[-.65+(.71+.38*stride)*hit,-.16,.38]};
  p.LowerArmL = {r:[-2+.69*hit,0,0]};
}

const reactions = new Set(['hit','hit_gut','hit_hard']);

// Start and finish in this fighter's own guard. The skull leads the shoulders
// on a high hit. A body blow drives the pelvis back before the chest folds.
function recoilPose(sp,p,name,f) {
  const hard = name === 'hit_hard', gut = name === 'hit_gut';
  const [weight,twist,delay] = {
    rook:[.86,.76,0], mika:[1.04,-.91,0], jet:[.96,1.18,-.45], dolly:[.73,-.64,.65]
  }[sp.name];
  const [,lead,trail] = styles[sp.name];
  const end = hard ? 22 : 15;
  const beat = (peak,release) => ss(0,peak+delay,f)*ss(end,release+delay,f);
  const hips = beat(gut ? 3 : hard ? 7 : 5,hard ? 10 : 6);
  const ribs = beat(gut ? 5 : hard ? 4 : 3,hard ? 6 : 4);
  const snap = beat(gut ? 6 : 2,gut ? 7 : 3);
  const arms = beat(hard ? 7 : 5,hard ? 9 : 6);
  const settle = ss(end*.43,end*.73,f)*ss(end,end*.73,f);
  const arc = weight*((gut ? .68 : hard ? -.82 : -.43)*ribs + (gut ? -.08 : .19)*settle);
  const turn = twist*((gut ? .16 : hard ? .74 : .39)*ribs - .1*settle);
  const offset = (joint,v) => { p[joint].r = add(p[joint].r,v); };
  p.Hips.p = add(p.Hips.p,[.031*twist*hips,-(gut ? .099 : hard ? .085 : .039)*hips,
    -(gut ? .107 : hard ? .12 : .06)*weight*hips]);
  offset('Hips',[0,.14*turn,0]);
  legTo(sp,p,'L',1,lead,0,0,.061,.09);
  legTo(sp,p,'R',-1,-trail,0,0,.061,-.39);
  offset('Spine',[arc*.56,.37*turn,-.19*turn]);
  offset('Chest',[arc*.44,.49*turn,-.11*turn]);
  offset('Neck',[(gut ? .06 : -.16)*snap,-.19*turn,.04*turn]);
  offset('Head',[(gut ? .12 : hard ? -.36 : -.26)*snap-.46*arc,
    twist*(gut ? .05 : .33)*snap-.6*turn,.14*twist*snap]);
  for (const [side,s] of [['L',1],['R',-1]]) {
    const open = (.9+.27*s*twist)*arms*weight;
    offset('UpperArm'+side,[(gut ? .38 : hard ? .51 : .23)*open,
      s*(gut ? .21 : -.09)*open,s*(gut ? -.13 : hard ? .6 : .21)*open]);
    offset('LowerArm'+side,[(gut ? .63 : hard ? 1.18 : .42)*open,0,s*(gut ? .21 : -.09)*open]);
  }
}

// Between exchanges each fighter resets their guard in two beats. The
// wrists finish after the elbows. Keep the planted lower body, and leave
// both ends of the loop in the same guard as the locomotion blend.
function resetGuard(name,p,t) {
  const beat = (start,peak,end) => ss(start,peak,t)*ss(end,peak,t);
  const turn = (joint,amount,x,y,z) => {
    p[joint].r=add(p[joint].r,mul([x,y,z],amount));
  };
  if (name==='rook') {
    // Roll one shoulder through, protect the chin with the other fist.
    const roll=beat(.08,.48,1.04), cover=beat(.32,.78,1.42);
    turn('Spine',roll,.075,.12,-.06);
    turn('Chest',roll,.06,.19,-.1);
    turn('Head',roll,-.06,-.26,.12);
    turn('UpperArmL',roll,-.41,-.16,.11);
    turn('LowerArmL',roll,.28,0,-.06);
    turn('UpperArmR',cover,-.18,.11,.06);
    turn('HandL',beat(.22,.62,1.15),-.22,.27,0);
  } else if (name==='mika') {
    // Slip behind the lead glove and weave back under the rear one.
    const slip=beat(.08,.43,.88), weave=beat(.57,.99,1.55);
    const duck=beat(.24,.71,1.27), side=slip-weave;
    turn('Spine',side,0,-.085,-.16);
    turn('Chest',side,0,-.18,-.13);
    turn('Chest',duck,.23,0,0);
    turn('Head',duck,-.21,0,0);
    turn('Head',side,0,.24,.13);
    turn('UpperArmL',slip,-.26,.13,-.08);
    turn('LowerArmL',slip,-.24,0,-.12);
    turn('UpperArmR',weave,-.28,-.09,.06);
    turn('LowerArmR',weave,-.15,0,.07);
  } else if (name==='jet') {
    // Check the distance twice with an open hand. Stop short of a jab.
    const check=beat(.13,.43,.77)+.72*beat(.77,.99,1.48);
    turn('Chest',check,.06,-.14,0);
    turn('Head',check,-.09,.11,0);
    turn('UpperArmL',check,-.58,.06,-.09);
    turn('LowerArmL',check,.57,0,-.11);
    turn('HandL',beat(.22,.52,.81)+beat(.84,1.09,1.52),.37,.54,0);
    turn('UpperArmR',check,.08,0,-.2);
  } else if (name==='dolly') {
    // Draw the elbows back, square up and open each hand for the clinch.
    const brace=beat(.06,.53,1.34);
    turn('Spine',brace,-.16,.08,0);
    turn('Chest',brace,-.11,.16,0);
    turn('Head',brace,.15,-.17,0);
    for (const [side,s] of [['L',1],['R',-1]]) {
      const gather=beat(.48-.15*s,.95-.15*s,1.69);
      turn('UpperArm'+side,brace,.29,0,.32*s);
      turn('LowerArm'+side,gather,-.28,0,-.16*s);
      turn('Fing'+side+'1',gather,0,0,.32*s);
      turn('Fing'+side+'2',gather,0,0,.31*s);
    }
  }
}

function aimEyes(p,T,point,look) {
  const head = fkOf(T,p,'Head');
  const target = qrot3(qconj(head.q),sub(point,head.p));
  for (const eye of EYES) {
    const [x,y,z] = sub(target,T[eye]);
    const pitch = Math.atan2(-y,Math.hypot(x,z));
    const gaze = Math.max(-.32,Math.min(.32,Math.atan2(x,z)));
    p[eye] = {r:[pitch*look,gaze*look,0]};
  }
}

function fighterPose(sp, clip, t, pose, T) {
  const name = clip.name, reaction = sp.hero && reactions.has(name);
  const idle = reaction || name.startsWith('idle'), shuffle = name === 'shuffle' || name === 'sidestep';
  const walk = shuffle || name === 'walk', run = name === 'run';
  if (!sp.hero && (!styles[sp.name] || !(idle || walk || run))) return pose;
  const [drop,lead,trail,reach,lean,turn] = styles[sp.name];
  const u = t/clip.len, w = reaction ? 0 : 2*PI*u;
  // On left heel strike the right arm is forward. The hands trail the
  // rib cage slightly while the chest turns against the pelvis.
  const rock = shuffle ? .32*C(w-.17) : walk || run ? C(w-.17) : S(w), spring = S(2*w-.4);
  const p = merge(pose);
  if (idle || walk || run) {
    const roll = S(w+.62);
    if (idle) {
      const bob = spring*(name === 'idle3' ? .022 : .012);
      const dz = .033*rock, dy = -drop+bob;
      p.Hips = { p: [.009*roll,dy,dz], r: [0,-.12*turn,-.018*roll] };
      for (const [side,s] of [['L',1],['R',-1]]) {
        legTo(sp,p,side,s,s > 0 ? lead : -trail,0,0,.061,s > 0 ? .09 : -.39);
      }
    } else travelPose(sp,p,u,name);
    // Turn the upper body against the advancing hip on a full stride.
    // At low speed leave the guard staggered, ready to strike.
    const strideOut = run || name === 'walk';
    const curl = run ? .163+lean*.52 : strideOut ? lean*.58 : lean;
    const twist = strideOut ? (run ? .19 : .106)*rock - turn*(run ? .08 : .22) - p.Hips.r[1] : 0;
    p.Spine = {r:[curl*.68+.024*spring,strideOut ? twist*.43 : -turn*.46,-roll*.035]};
    p.Chest = {r:[curl*.32+.024*roll,strideOut ? twist*.57 : -turn*.41-(idle ? .044 : .21)*rock,.042*roll]};
    const toss = !sp.hero && name === 'idle2' ? pose.Head.r[2]*.55 : 0;
    const steady = -twist-p.Hips.r[1];
    p.Neck = {r:[.19,strideOut ? steady*.42 : turn*.42,-.018*roll]};
    p.Head = {r:[-curl-.123-.022*spring,strideOut ? steady*.58 : turn*.52+(idle ? .052 : .29)*rock,toss]};
    for (const [side,s] of [['L',1],['R',-1]]) {
      const high = s < 0 ? .065 : -.009;
      const jab = s > 0 ? reach : -.08;
      const open = sp.name === 'dolly' && !run;
      const point = sp.name === 'jet' && s > 0 && idle;
      if (strideOut) {
        // Elbows drive back on the planted side. The forearm closes a
        // little later as the fist returns, then opens past the ribs.
        const back = s*C(w-.22), trail = s*C(w-.49);
        const drive = run ? (sp.name === 'dolly' ? .74 : .86) : .34;
        const arm = run ? -.26 : -.48-high-.45*jab;
        const bend = run ? -1.65 : -2.07+.65*jab+(open ? .26 : 0);
        p['UpperArm'+side] = {r:[arm+back*drive,-s*.14,s*((open ? .38 : .22)+.055*back)]};
        p['LowerArm'+side] = {r:[bend+(run ? .105 : .135)*trail,0,s*(run ? .095 : .17)]};
        p['Hand'+side] = {r:[.04-.09*trail,-s*.22,-s*.055]};
      } else {
        const swing = idle ? .065 : .105;
        p['UpperArm'+side] = {r:[-.588-high-jab+s*swing*(idle ? rock : C(w-.32)),-s*.095,s*((open ? .378 : .277)+.042*spring)]};
        p['LowerArm'+side] = {r:[-2.27+jab*1.40+(open ? .29 : point ? .23 : 0)-s*.073*roll,0,s*.212]};
        p['Hand'+side] = {r:[.04,-s*.27,-s*.1]};
      }
      if (open || point) {
        // Dolly reaches for a clinch, Jet gauges the distance with an open lead.
        const curl = open ? .769 : .42;
        p['Fing'+side+'1'] = {r:[0,0,-s*(curl+.13*roll)]};
        p['Fing'+side+'2'] = {r:[0,0,-s*(curl+.26)]};
        p['Thumb'+side] = {r:[.06,s*.4,-s*.25]};
      } else if (walk) {
        p['Fing'+side+'1'] = { r:[0,0,-s*1.43] };
        p['Fing'+side+'2'] = { r:[0,0,-s*1.61] };
        p['Thumb'+side] = { r:[.69,-s*.04,-s*.75] };
      }
    }
  }
  if (sp.hero && name === 'idle2') {
    resetGuard(sp.name,p,t);
    // Track a standing opponent as the shoulders roll and the head slips.
    // Ease out to neutral before this two-second loop returns to guard.
    const scale = {rook:1.08, mika:.98, jet:1, dolly:1.15}[sp.name] / sp.scale;
    aimEyes(p,T,mul([0,1.54,1.85],scale),ss(0,.17,t)*ss(1.94,1.55,t));
  }
  if (name === 'idle_portrait') {
    // The camera is offset to the right of a three-quarter guard.
    // Split the turn over the neck and skull. Keep the eyes on the lens
    // as the head catches up and glance back before the loop closes.
    const [delay, tilt, nod] = {rook:[.09,-.025,.06], mika:[.04,.068,.035],
      jet:[.02,-.082,-.052], dolly:[.115,.033,.08]}[sp.name];
    const look = ss(delay,delay+.10,t)*ss(3.36,3.22,t);
    const turnIn = ss(delay+.085,delay+.49,t)*ss(3.6,3.19,t);
    const dip = ss(.47,.69,t)*ss(1.02,.69,t);
    const yaw = -.33*turnIn;
    p.Neck.r[1] += .4*yaw;
    p.Head.r = add(p.Head.r,[nod*dip,.6*yaw,tilt*turnIn]);
    // Express the solo camera in head space at each key, including
    // the guard's weight shift. Both eyes converge on the same point.
    const scale = {rook:1.08, mika:.98, jet:1, dolly:1.15}[sp.name] / sp.scale;
    const lens = qrot3(quat([0,-.78,0]), mul([.57,1.45,2.12],scale));
    aimEyes(p,T,lens,look);
  }
  if (reaction) {
    recoilPose(sp,p,name,t*60);
    if (clip.interrupted && t*60 < 11) kickPose(sp,p,'kick',18+15*t*60/11,true);
  }
  if (name === 'headbutt' || name === 'lariat') dollyPose(sp,p,name,t*60);
  if (name === 'backfist') backfistPose(sp,p,t*60);
  if (name === 'launcher') launcherPose(sp,p,t*60);
  if (name === 'grab' || name === 'knee' || name === 'throw') grapplePose(sp,p,name,t*60);
  if (name === 'finisher' || name === 'hammer') finishPose(sp,p,t*60);
  if (name === 'spin' && sp.name !== 'dolly') spinPose(sp,p,t*60);
  if (name === 'jump' || name === 'jumpkick' || name === 'land' || name === 'airreturn' || name === 'dropkick') aerialPose(sp,p,name,t*60);
  if (name === 'kick' || name === 'dashkick' || name === 'stomp') kickPose(sp,p,name,t*60);
  if (name === 'punch1' || name === 'punch2') {
    // The shoulder leads the wrist. Protect the opposite cheek through
    // extension, then draw the punching elbow down on the return.
    const s = name === 'punch1' ? -1 : 1, arm = s > 0 ? 'L' : 'R', guard = s > 0 ? 'R' : 'L';
    const hit = ss(.17,.36,u)*ss(.86,.62,u), recover = gauss(u-.8,.11);
    // Each lunge advances 5 cm per tick through the last active
    // frame minus one. Let the lead step reach first, then gather
    // the rear foot in time to chain directly into the next clip.
    const f = t*60, last = name === 'punch1' ? 13 : 15;
    const load = gauss(u-.18,.102), weight = ss(.15,.40,u)*ss(.98,.53,u);
    const contact = (last+1)/2;
    const front = ss(0,contact,f), back = ss(contact,last,f);
    const step = v => .05*(last*v-Math.min(f,last))/sp.scale;
    const arc = v => 4*v*(1-v);
    p.Hips = {p:[-.028*load+.024*weight,-drop-.072*load-.057*weight,.052*weight-.028*load],
      r:[0,p.Hips.r[1]*.62+.045,.028*weight*s]};
    // Lower the pelvis just enough for the wide double support.
    // Measure from each turned hip so short legs also reach the street.
    for (const s of [-1,1]) {
      const hw = sp.hw ?? .10, hip = qrot3(quat(p.Hips.r),[s*hw,-.06,0]);
      const dx = s*(hw+.061)-hip[0]-p.Hips.p[0];
      const dz = (s>0 ? lead+step(front) : -trail+step(back))-hip[2]-p.Hips.p[2];
      const room = Math.sqrt(Math.max(0,.857**2-dx*dx-dz*dz));
      p.Hips.p[1] = Math.min(p.Hips.p[1],room+.044-.97-hip[1]);
    }
    legTo(sp,p,'L',1,lead+step(front),.112*arc(front),-.18*arc(front),.061,.09);
    legTo(sp,p,'R',-1,-trail+step(back),.132*arc(back),.38*arc(back),.061,-.39);
    const twist = s*.14*hit;
    const offset = (joint, v) => { p[joint] = { ...p[joint], r:add(p[joint].r,v) }; };
    offset('Chest',[.045*hit,-twist,twist*.4]);
    offset('Head',[-.07*hit,twist,0]);
    offset('UpperArm'+arm,[.25*recover,twist,-s*.085*recover]);
    offset('LowerArm'+arm,[-.31*recover,0,0]);
    offset('UpperArm'+guard,[-.17*hit,s*.2*hit,0]);
    offset('Hand'+arm,[0,s*.72*hit,0]);
  }
  // Drive the scapula ahead of extension. Translation is relative to
  // the chest, and every clip keys both pivots to release the previous pose.
  for (const [sd,side] of [['L',1],['R',-1]]) {
    const arm = 'UpperArm'+sd;
    const striking = name === (side > 0 ? 'punch2' : 'punch1');
    const reach = striking ? ss(.13,.34,u)*ss(.84,.60,u) : 0;
    const lift = idle ? .5 + .35*side*S(w+.8) : walk || run ? .45+.42*side*rock : 0;
    p[arm] = {...p[arm],pivot:[-side*.015*reach,.016*lift+.03*reach,.021*lift+.058*reach]};
  }
  return p;
}

function emit(sp) {
  const glb = new Glb();
  writeFace(sp);
  if (sp.hero) {
    writeSet(TEX, 'top_' + sp.name, workwear(sp,false), 1.3);
    writeSet(TEX, 'trouser_' + sp.name, workwear(sp,true), 1.35);
  }
  const mats = materials(glb, sp);
  const { m: g, world } = build(sp);
  const { T, M, world: bindAt } = skeleton(sp); // after build(): a long coat's skirt bones are placed from its cloth
  const FR = M.H.R; // expression offsets are in head units
  // two skinned mesh nodes: Face (the head surface with its lids and ears, the lash rims: the expression morph targets) and
  // Body (the rest). A morphed mesh draws on its own and reads every target per vertex, so only the head carries them.
  const targets = faceTargets(g, M, HEAD_GROUPS);
  const names = FACE_TARGETS.filter((n) => HEAD_GROUPS.some((h) => targets[n][h]?.any));
  const head = [], body = [], hairCards = [];
  for (const [gg, mi] of g.prims(mats)) {
    const gname = [...g.groups].find(([, x]) => x === gg)[0];
    if (HEAD_GROUPS.includes(gname)) { gg.targets = names.map((n) => targets[n][gname]); head.push([gg, mi]); } else if (HAIR_GROUPS.includes(gname)) hairCards.push([gg, mi]); else body.push([gg, mi]);
  }
  const BONES = bonesOf(sp), JI = Object.fromEntries(BONES.map((n, i) => [n, i]));
  const jointNodes = BONES.map((n) => glb.node({ name: n, translation: T[n] }));
  BONES.forEach((n, i) => { if (PARENT[n] !== -1) (glb.nodes[jointNodes[JI[PARENT[n]]]].children ||= []).push(jointNodes[i]); });
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((n, i) => { const w = bindAt[n]; ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16); });
  glb.skins.push({ name: 'Armature', inverseBindMatrices: glb.acc(ibm, 'MAT4', 5126, 0), joints: jointNodes, skeleton: jointNodes[0] });
  const meshNodes = [glb.node({ name: 'Body', mesh: glb.mesh(sp.name + '_body', body), skin: 0 }), glb.node({ name: 'Face', mesh: glb.mesh(sp.name + '_head', head, null, names), skin: 0 })];
  if (hairCards.length) meshNodes.push(glb.node({ name: 'Hair', mesh: glb.mesh(sp.name + '_hair', hairCards), skin: 0 })); // its own mesh: alpha-tested cards cast no shadow (the game turns that off by this name)
  const s = sp.scale ?? 1; // the root hip node scales the whole body
  glb.nodes[jointNodes[0]].translation = [0, T.Hips[1] * s, 0];
  glb.nodes[jointNodes[0]].scale = [s, s, s];
  glb.sceneNodes.push(...meshNodes, jointNodes[0]);
  const clips = sp.hero && sp.name !== 'dolly'
    ? CLIPS.flatMap(c=>reactions.has(c.name) ? [c,{...c,interrupted:true}] : [c]) : CLIPS;
  for (const c of clips) {
    if (c.only && !c.only.includes(sp.name)) continue;
    if ((c.name === 'sidestep' || c.name === 'shuffle') && !travelSpeed[sp.name]) continue;
    // Half ticks on the pivot keep the toe planted even at fractional
    // playback times when the engine interpolates the hip translation.
    const pivot = sp.hero && c.name === 'spin' && sp.name !== 'dolly';
    const stepping = sp.hero && ['punch1','punch2','launcher','backfist'].includes(c.name);
    const strike = ['headbutt','lariat','kick','dashkick','stomp','land','jumpkick','dropkick','airreturn','finisher','hammer','throw','knee'].includes(c.name);
    const samples = pivot || stepping ? 120 : sp.hero && (strike || reactions.has(c.name)) ? 60 : 30;
    // Fifty intervals put exact keys on both heel contacts and both toe-offs.
    const n = travelSpeed[sp.name] && stride[c.name] ? 51 : Math.max(2, Math.round(c.len * samples) + 1);
    const times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * c.len);
    const poses = times.map((t) => {
      const pose = fighterPose(sp, c, t, { ...c.pose(t), ...faceHands(c.name, t / c.len, sp.hero) }, T);
      return coatPose(sp, T, c.name, t, armsOut(sp, shieldArm(sp, c.name, t, pose)));
    }), chans = [];
    // Couple the last bend to the middle joint, including the relaxed
    // lead and walking overrides. Leave extended hands free to open.
    if (sp.hero) for (const p of poses) for (const sd of ['L','R']) {
      const middle = p['Fing'+sd+'2'].r[2];
      p['Fing'+sd+'3'] = {r:[0,0,middle*.55*ss(.12,1.45,Math.abs(middle))]};
    }
    for (const name of BONES) {
      if (HELPERS.includes(name)) continue;
      const rot = [], pos = [];
      let prev = null;
      poses.forEach((p, i) => {
        let r = (p[name] && p[name].r) || [0, 0, 0];
        if (c.loop && i === n - 1) r = (poses[0][name] && poses[0][name].r) || [0, 0, 0];
        let q = p[name]?.q ?? quat(r);
        if (c.loop && i === n - 1 && poses[0][name]?.q) q = poses[0][name].q;
        if (prev && q[0] * prev[0] + q[1] * prev[1] + q[2] * prev[2] + q[3] * prev[3] < 0) q = q.map((v) => -v); // keep one hemisphere
        prev = q; rot.push(...q);
        let o = (p[name] && p[name].p) || [0, 0, 0];
        if (c.loop && i === n - 1) o = (poses[0][name] && poses[0][name].p) || [0, 0, 0];
        if (name === 'Hips') pos.push(T.Hips[0] + o[0] * s, T.Hips[1] * s + o[1] * s, T.Hips[2] + o[2] * s);
      });
      const node = jointNodes[JI[name]];
      // face and hand bones are keyed in every clip (the game layers blinks over the lids and reads the clip's value back)
      const always = FACE_BONES.includes(name) || HAND_BONES.includes(name) || COAT_BONES.includes(name);
      if (always || rot.some((v, i) => Math.abs(v - [0, 0, 0, 1][i % 4]) > 1e-6)) chans.push({ node, path: 'rotation', times, values: rot });
      // Bake the helper alongside its source track for clip blends.
      const helper = HINGES[name.slice(0,-1)];
      if (sp.hero && helper) {
        const values = [];
        for (let i=0; i<rot.length; i+=4) {
          const q = rot.slice(i,i+4);
          q[3] += q[3]<0 ? -1 : 1;
          values.push(...qnorm(q));
        }
        chans.push({node:jointNodes[JI[helper+name.at(-1)]],path:'rotation',times,values});
      }
      if (sp.hero && name.startsWith('UpperArm')) {
        const values = poses.flatMap((p,i)=>add(T[name],(c.loop && i===n-1 ? poses[0] : p)[name].pivot));
        chans.push({node,path:'translation',times,values});
        // The scapula slides forward before the punch extends. Both
        // rotations must pivot at the translated shoulder.
        chans.push({node:jointNodes[JI['Deltoid'+name.at(-1)]],path:'translation',times,values});
      }
      if (name === 'Hips') chans.push({ node, path: 'translation', times, values: pos });
      if (COAT_BONES.includes(name)) chans.push({ node, path: 'translation', times, values: poses.flatMap((p, i) => (c.loop && i === n - 1 ? poses[0] : p)[name].tr) });
      if (FACE_BONES.includes(name)) {
        const tv = []; poses.forEach((p, i) => { const pp = (c.loop && i === n - 1 ? poses[0] : p)[name]?.p ?? [0, 0, 0]; tv.push(T[name][0] + pp[0] * FR, T[name][1] + pp[1] * FR, T[name][2] + pp[2] * FR); });
        chans.push({ node, path: 'translation', times, values: tv });
      }
    }
    if (travelSpeed[sp.name] && stride[c.name]) {
      const {step, contact} = stride[c.name];
      const duration = 2*step*s / (contact*travelSpeed[sp.name]);
      for (let i=0; i<n; i++) times[i] = duration*i/(n-1);
    }
    // Pooled rigs can leave select at any point. Restore neutral eyes
    // on every other clip, using the final duration after stride retiming.
    if (sp.hero && c.name !== 'idle_portrait' && c.name !== 'idle2') for (const eye of EYES) {
      chans.push({node:jointNodes[JI[eye]], path:'rotation', times:[0,times[n-1]],
        values:[0,0,0,1,0,0,0,1]});
    }
    // Keep the end key at the retimed duration. Constant tracks still reset pooled rigs.
    if (sp.hero) for (const channel of chans) {
      const width = channel.path === 'rotation' ? 4 : 3;
      if (channel.values.every((v,i) => v === channel.values[i%width])) {
        channel.times = [0,channel.times.at(-1)];
        channel.values = channel.values.slice(0,2*width);
      }
    }
    glb.anim(c.interrupted ? c.name+'_kick' : c.name, chans);
  }
  glb.write(join(OUT, sp.name + '.glb'));
  console.log(sp.name, 'tris', g.tris(), 'targets', names.join(','));
}

// a big gut pushes the arms out: they hang clear of it in every clip (the rest of the rig stays the same)
function armsOut(sp, pose) {
  if (!sp.armOut) return pose;
  const o = { ...pose };
  for (const [n, sg] of [['UpperArmL', 1], ['UpperArmR', -1]]) { const r = pose[n]?.r ?? [0, 0, 0]; o[n] = { ...pose[n], r: [r[0], r[1], r[2] + sg * sp.armOut] }; }
  return o;
}

// fighters, enemies, bosses: proportions, outfit pieces and colours. Silhouette first: each type differs in bulk, head
// shape and outline (hood, mohawk, long coat, tails, top hat, hard hat, plates) before colour.
export const SPECS = [
  // fighters
  { name: 'rook', hero: true, neckShort: 0.012, fig: { waist: 0.88 }, shoulders: 2.30, heads: 7.36, skull: { chinZ: 1.07, slope: 0.58, chin: 1.15, w:.955, jaw:.978, cheek:.975 }, face: { lidUp: 0.15, lidLow: -0.31, browTilt: -0.09, mw:.29, muzzle:.71, lipU:.72, lipL:.75, cheek: 1.01, hollow:.9, ear:.88, noseW: 1.08, hook: 0.6, brow: 1.5, browThick: 0.09, jawAng: .78, chin: 1.15, cleft: 0.5 }, paint: { age: 0.46, stubble: 2.25, shadow: 2.1, ruddy: 0.32, hairline: true, iris: 0x5a3418, scars: [[0.17, 0.27, 0.28, 0.13, 0.01, false]] },
    stubble: true, frown: true, scale: 1.06, width: 1.36, chest: 1.24, sw: 0.23, arm: 1.28, armLen:1.054, leg: 1.09, head: 1.12, hand: 1.2, jaw: 1.265, neck: 1.2, hair: 'crop', gloves: true, belt: true, boots: true,
    // a plain black cotton tee (B-PT16: the leather jacket made him look like Arthur), short sleeves, his jeans and boots
    top: 'tee', sleeves: 'short', bottom: 'jeans',
    colors: { skin: 0xc98e60, shirt: 0x24252b, pants: 0x30456a, shoes: 0x3b2618, hair: 0x2a1d14, accent: 0xb02a2a, outer: 0x4a2a1c, glove: 0xb8231f, belt: 0x201a14 } },
  // Dolly, the fourth fighter: a big docks mechanic, the grappler (research: a roster reads when each fighter's main thing shows
  // in the look): broad shoulders, thick arms and leather work gloves, iron-grey hair in a bun under a bandana, coveralls
  // with the top half peeled down and the sleeves knotted at her waist over a plain ribbed tank
  { name: 'dolly', hero: true, fig: { waist: 0.958, hip: 1.04, bust: 0.91 }, neckShort: 0.03, hairlineH: 0.64, shoulders: 2.34, heads: 7.37, skull: { w: .99, slope: 0.3, chin: 1.14, jaw:.95 }, adam: false, face: { jawAng: 1.15, chin: 1.05, brow: 1.25, browTilt: -0.05, eyeR:.16, lidLow: -.28, browThick: 0.075, noseW: 1.15, cheek: 1.10, hollow:.39, ear:.92, lipU: 0.95, lipL: 1.05, mw: 0.25, tilt: 0.02, lidUp: .148, naso: 0.8 }, paint: { age: 0.55, browColor: 0x291810, iris: [0.2, 0.28, 0.32], hairline: true, freckles: 0.5, ruddy: 0.3, scars: [[-0.3, 0.3, -0.16, 0.2, 0.01, false]] },
    scale: 1.13, width: 1.5, chest: 1.2, sw: 0.255, hw: 0.125, arm: 1.32, armLen:1.05, leg: 1.115, head: 1.03, hand: 1.2, jaw: 1.05, neck: 1.05, hair: 'bun', headband: true, boots: true, gloves: true, tiedSleeves: true,
    top: 'tank', shirtFab: 'cloth', bottom: 'cargo', pantsFab: 'cloth', temper: 'anger',
    colors: { skin: 0x8c5c3c, shirt: 0xb6b1a2, pants: 0x3f5a4c, shoes: 0x2a1c12, hair: 0x8f897e, accent: 0xc8601e, band: 0xc8601e, glove: 0x7a5a30, belt: 0x1a1510 } },
  { name: 'mika', hero: true, hoops: true, fig: { waist: .939, hip: 1.04, bust: .76 }, neckShort: .026, neck: .94, hairlineH: .53, shoulders: 2.055, heads: 7.48,
    skull: { w: 0.96, h: 0.97, d: 0.96, slope: .28, chin: 1.16, jaw:1.01, cheek:1.035 }, adam: false,
    face: { eyeR: .169, eyeX: .409, prot: .232, lidUp: .218, lidLow: -.273, browTilt: -.052, browGap: .121, browLen: .682,
    noseLen: .93, noseW: .98, noseProj: .98, tipUp: 1, lipU: .85, lipL: .87, mw: .246, cheek: 1.13, hollow:.08, ear:.88, jawAng: 0.6, chin: .66, chinW: 1.1,
    brow: .89, browThick: .059, browArch: .051, browY: .167, tilt: .076, socket: .91, lidTaper: .64, chinRound: .059, relax: .32, naso: .28 },
    paint: { freckles: .85, liner: .09, rouge: 0xd78b77, browColor: 0x421916, ruddy: 0.34, eyeShadow: [0.55, 0.36, 0.36], eyeShadowAmt: .16, iris: [.24,.49,.34], hairline: true },
    scale: 0.97, width: .98, chest: .99, sw: 0.185, hw: .093, armLen:1.055, arm: 1.17, leg: 1.227, head: 1.14, hand: 1.10, jaw: 0.75, nose: 0.8, hair: 'ponytail', hairRoot: [0, 0.203, -0.1], hairB: [0, -0.13, -0.06], headband: true, wristband: true,
    top: 'tank', bottom: 'tight', pantsFab: 'cloth', lip: 0x9d3741,
    colors: { skin: 0xeab089, shirt: 0xf5a925, pants: 0x262836, shoes: 0xe8e8e8, hair: 0x8a2d1a, accent: 0xd03040, band: 0xd03040 } },
  { name: 'jet', hero: true, neckShort: 0.028, fig: { hip: 0.93, waist: 0.87 }, shoulders: 2.24, heads: 7.5, skull: { w: 0.98, d: 1.0, occ: 1.04, chinZ: 1.02 }, recede: 0.02, face: { noseW: 1.35, noseLen: 0.95, noseProj: 0.95, hollow:.76, ear:.89, lipU: 1.35, lipL: 1.4, mw: 0.27, lidUp: 0.17, lidLow: -0.29, browTilt: -0.095, browThick: 0.084, cheek: 1.26, jawAng: 1.1 }, paint: { chinstrap: true, browColor: 0x231411, browSlit: 1, beardColor: [0.07, 0.05, 0.04], iris: [0.16, 0.09, 0.05], crestFade: true },
    scale: 1.0, width: 1.1, chest: 1.14, sw: 0.205, arm: 1.19, armLen:1.06, leg: 1.025, head: 1.13, hand: 1.17, hair: 'mohawk', shades: true, wristband: true,
    top: 'cutoff', bottom: 'cargo', pantsFab: 'cloth', shirtFab: 'knit', kneepads: true,
    colors: { skin: 0x8a5838, shirt: 0x2f9a72, pants: 0x55583a, shoes: 0xf0d030, hair: 0xe0e0e8, accent: 0xf0d030, band: 0xf0d030, pad: 0x202020 } },
  // enemies
  { name: 'thug', sneakers: true, shoulders: 2.3, heads: 7.4, skull: { w: 1.02, h: 0.97, slope: 0.85, chin: 1.1, occ: 0.96 }, face: { noseW: 1.25, hook: 0.3, crook: 0.6, brow: 1.5, browThick: 0.07, eyeR: 0.16, socket: 1.25, jawAng: 1.4, chin: 1.1, jowl: 0.4, cheek: 0.8 }, paint: { age: 0.3, scars: [[-0.55, -0.05, -0.42, -0.35, 0.012, true]], tattoos: [{ kind: 'bars', x: -0.78, y: 0.12, s: 0.08 }], iris: [0.3, 0.24, 0.16] },
    stubble: true, frown: true, scale: 1.02, width: 1.2, sw: 0.215, arm: 1.15, leg: 1.1, head: 1.1, jaw: 1.2, hair: 'beanie', hatFab: 'knit', hood: true,
    top: 'hoodie', shirtFab: 'cloth', bottom: 'jeans', boots: false,
    colors: { skin: 0xc0906a, shirt: 0x5a2626, pants: 0x34384a, shoes: 0x1c1c1c, hair: 0x1a1410, accent: 0x2a2a2a, hat: 0x282828, band: 0xd8d8d8 } },
  { name: 'punk', shoulders: 2.1, heads: 7.6, skull: { w: 0.94, h: 1.03, temple: 0.94, cheek: 0.97, chin: 0.85 }, face: { noseLen: 1.05, noseW: 0.85, hook: 0.2, cheek: 1.2, hollow: 0.8, jawAng: 0.8, chin: 1.3, chinW: 0.7, brow: 0.9, browThick: 0.035, eyeR: 0.17, tilt: 0.1 }, paint: { liner: 1, browSparse: 0.3, scalp: 0.6, iris: [0.3, 0.38, 0.4], tattoos: [{ kind: 'tear', x: 0.37, y: -0.17, s: 0.05 }, { kind: 'star', x: -0.6, y: -0.18, s: 0.09 }, { kind: 'tribal', x: 0.78, y: 0.32, s: 0.16 }] }, piercings: [[0.12, -0.36, 0.022], [-0.55, 0.25, 0.018], [-0.47, 0.27, 0.018]], lipRing: true,
    war: 0xb02060, frown: true, scale: 0.97, width: 0.88, sw: 0.19, arm: 0.95, head: 1.12, hair: 'mohawk', mohawk: 1.5, pads: true, spikes: true, padMat: 'outer', wristband: true, boots: true, belt: true,
    top: 'none', outer: true, outerKind: 'vest', outerFab: 'leather', openFront: 0.55, bottom: 'tight', pantsFab: 'cloth',
    colors: { skin: 0xe0b890, shirt: 0x2a2a30, pants: 0x4a2a5a, shoes: 0x101010, hair: 0x30d0a0, accent: 0xa0a0b0, outer: 0x18181c, band: 0x101010 } },
  { name: 'runner', sneakers: true, shoulders: 2.05, heads: 7.65, skull: { w: 0.96, d: 0.93, occ: 0.95, slope: 0.35 }, face: { mono: 1, fold: 0, lidUp: 0.24, eyeR: 0.165, tilt: 0.1, noseProj: 0.75, cheek: 1.25, hollow: 0.5, jawAng: 0.9, chin: 0.9, socket: 0.8, brow: 0.75, browThick: 0.05, browArch: 0.015 }, paint: { iris: [0.12, 0.07, 0.04], shadow: 0.2, hairline: true },
    scale: 0.95, width: 0.82, sw: 0.185, hw: 0.095, arm: 0.92, leg: 0.95, legLen: 1.04, head: 1.1, hair: 'capback', jaw: 0.9,
    top: 'longsleeve', outer: true, outerKind: 'jacket', outerFab: 'cloth', openFront: 0.12, bottom: 'joggers', pantsFab: 'cloth',
    colors: { skin: 0xb07e58, shirt: 0xe8e8e8, pants: 0x2a2e3a, shoes: 0xd04030, hair: 0x201810, accent: 0xd04030, outer: 0x2a5aa8, hat: 0xd04030, band: 0xe8e8e8 } },
  { name: 'knifer', shoulders: 2.1, heads: 7.6, skull: { w: 0.95, h: 1.04, temple: 0.95 }, recede: 0.14, face: { eyeR: 0.16, socket: 1.3, brow: 1.3, bags: 1, lidUp: 0.22, tilt: -0.03 }, paint: { age: 0.35, iris: [0.35, 0.4, 0.3], scars: [[0.27, 0.36, 0.47, -0.04, 0.011, true]], hairline: true },
    frown: true, scale: 1.0, width: 0.92, sw: 0.195, arm: 1.0, head: 1.1, jaw: 0.9, mask: true, hair: 'crop', boots: true,
    top: 'longsleeve', outer: true, outerKind: 'longcoat', outerFab: 'leather', openFront: 0.3, bottom: 'tight', pantsFab: 'cloth', gloves: false,
    colors: { skin: 0xc49470, shirt: 0x2a2a2a, pants: 0x1c2a1c, shoes: 0x101010, hair: 0x101010, accent: 0x505850, outer: 0x3a3a30, mask: 0x6a1a1a } },
  { name: 'bruiser', fig: { waist: 0.86, hip: 0.84 }, shoulders: 2.6, heads: 7.25, skull: { w: 1.02, h: 0.97, slope: 0.9, chin: 1.15, occ: 0.95, temple: 0.97 }, face: { brow: 1.7, browThick: 0.075, eyeR: 0.15, socket: 1.35, noseW: 1.4, crook: -0.8, hook: 0.5, noseProj: 0.9, jawAng: 1.6, chin: 1.4, jowl: 0.3, cauli: 1, earOut: 1.3, cheek: 0.9, naso: 1.2 }, paint: { scalp: 1, age: 0.45, iris: [0.3, 0.25, 0.18], scars: [[0.3, 0.32, 0.5, -0.12, 0.012, true], [-0.2, 0.78, 0.15, 0.56, 0.014, true]], tattoos: [{ kind: 'cross', x: -0.84, y: 0.2, s: 0.1 }] },
    stubble: true, scar: true, frown: true, goatee: true, scale: 1.24, width: 1.6, chest: 1.3, sw: 0.27, hw: 0.12, arm: 1.55, leg: 1.0, head: 1.05, hand: 1.45, jaw: 1.4, neck: 1.35, hair: 'none', belt: true, boots: true, wristband: true,
    top: 'cutoff', shirtFab: 'cloth', bottom: 'cargo', pantsFab: 'cloth',
    colors: { skin: 0xb07a52, shirt: 0xd0ccb8, pants: 0x4a4430, shoes: 0x201810, hair: 0x281810, accent: 0x8a2a1a, belt: 0x141010, band: 0x101010 } },
  // the ranged thrower: tall and lean, forward cap, spiky hair under it, a sleeveless vest over a tee, shorts
  { name: 'thrower', sneakers: true, shoulders: 2.05, heads: 7.7, skull: { w: 0.95, h: 1.04 }, face: { noseLen: 1.1, noseW: 0.95, eyeR: 0.17, brow: 0.9, cheek: 0.9, hollow: 0.3, chin: 0.9, jawAng: 0.9, mw: 0.24, lipU: 0.9 }, paint: { freckles: 0.7, stubble: 0.6, iris: [0.35, 0.5, 0.6], hairline: true, tattoos: [{ kind: 'star', x: -0.55, y: -0.2, s: 0.06, color: [0.06, 0.08, 0.18] }] },
    stubble: true, scale: 1.0, width: 0.86, sw: 0.19, hw: 0.095, arm: 1.02, leg: 0.98, legLen: 1.06, head: 1.1, jaw: 1.0, hair: 'cap', wristband: true,
    top: 'tee', outer: true, outerKind: 'vest', outerFab: 'cloth', openFront: 0.4, sleeves: 'short', bottom: 'shorts', pantsFab: 'cloth',
    colors: { skin: 0xd09a70, shirt: 0xe0c040, pants: 0x3a4a2a, shoes: 0x6a6a6a, hair: 0x302010, accent: 0x50a030, outer: 0x2a3a20, hat: 0x50a030, band: 0xe0c040 } },
  // the guard: broad, riot helmet with a visor, armour plates and pads (the shield is a separate prop in the game)
  { name: 'guard', fig: { hip: 0.86 }, shoulders: 2.45, heads: 7.35, skull: { w: 1.03, chin: 1.15 }, shield: true, face: { eyeR: 0.16, brow: 1.3, jawAng: 1.5, chin: 1.3, cleft: 1, noseW: 1.1, noseLen: 1.05, cheek: 0.9, lidUp: 0.26, mw: 0.24, lipU: 0.8, lipL: 0.9 }, paint: { shadow: 0.4, age: 0.25 },
    frown: true, scale: 1.08, width: 1.35, chest: 1.1, sw: 0.235, hw: 0.11, arm: 1.25, leg: 1.0, head: 1.0, hand: 1.35, jaw: 1.25, neck: 1.2, hair: 'helmet', pads: true, padMat: 'metal', armor: true, gloves: true, boots: true, belt: true, kneepads: true,
    top: 'longsleeve', shirtFab: 'cloth', bottom: 'cargo', pantsFab: 'cloth',
    colors: { skin: 0xb88a64, shirt: 0x1c2638, pants: 0x232a36, shoes: 0x111111, hair: 0x202020, accent: 0xd0d8e0, metal: 0x3a4a64, helmet: 0x26324a, glove: 0x161616, belt: 0x0e0e0e, pad: 0x3a4a64 }, eyes: 0xa0c0ff },
  // the heckler: a big soft-bellied man in a red foam-front cap that says "Dumb", a grimy stained tee, faded jeans and
  // work boots, a mullet and a scruffy moustache (a regular enemy: a wild haymaker and a shoulder charge)
  { name: 'heckler', seed: [6, 119], fig: { waist: 1 }, shoulders: 2.05, heads: 7.4, skull: { w: 1.02, h: 0.98, chinZ: 0.93, chin: 0.9, slope: 0.7 }, recede: 0.16, face: { noseW: 1.2, noseLen: 1.05, hook: 0.15, crook: 0.3, brow: 1.2, browThick: 0.06, eyeR: 0.155, socket: 1.1, jawAng: 1.1, chin: 1.0, jowl: 0.7, cheek: 0.95, naso: 1.1, lipU: 0.85, mw: 0.25 },
    paint: { age: 0.35, ruddy: 0.8, stubble: 0.85, shadow: 0.3, iris: [0.3, 0.38, 0.45], hairline: true, browColor: [0.3, 0.2, 0.12], beardColor: [0.34, 0.23, 0.13] },
    // B-PT18: a comic silhouette, not a brawler: slender arms, narrow sloping shoulders, a soft chest and a round belly
    stubble: true, frown: true, moustache: 'thick', scale: 1.04, width: 1.3, belly: 3.4, chest: 0.86, softChest: 0.24, armOut: 0.2, sw: 0.188, hw: 0.105, arm: 0.78, leg: 1.0, head: 1.08, hand: 1.15, jaw: 1.15, neck: 1.1,
    hair: 'foamcap', boots: true, belt: true, top: 'tee', sleeves: 'short', shirtFab: 'dirty', shirtTile: 1.0, bottom: 'jeans', pantsFab: 'denim',
    colors: { skin: 0xd49a78, shirt: 0xf4f0e6, pants: 0x46607e, shoes: 0x4a3220, hair: 0x5a3c22, accent: 0x8a2a1a, belt: 0x3a2614 } },
  // the creep: a pale, sweaty man in a long worn trench coat (collar up, belted loose), a fedora over a bald pate, a pencil
  // moustache and dark rings under the eyes; he enjoys being hit (a regular enemy)
  { name: 'creep', shoulders: 2.1, heads: 7.6, skull: { w: 0.96, h: 1.05, temple: 0.92, cheek: 0.96, chin: 0.8, chinZ: 0.96, slope: 0.2 }, face: { eyeR: 0.165, socket: 1.35, bags: 1.4, lidUp: 0.2, noseLen: 1.12, noseW: 0.9, hook: 0.35, cheek: 0.8, hollow: 0.9, jawAng: 0.75, chin: 0.85, chinW: 0.75, brow: 0.8, browThick: 0.03, browArch: 0.06, mw: 0.26, lipU: 0.7, lipL: 0.9 },
    paint: { age: 0.45, shadow: 0.2, iris: [0.32, 0.3, 0.22], eyeShadow: [0.5, 0.36, 0.38], eyeShadowAmt: 0.45, browColor: [0.25, 0.2, 0.16], beardColor: [0.2, 0.15, 0.12], ruddy: 0.15 },
    moustache: 'pencil', scale: 1.0, width: 0.95, sw: 0.2, hw: 0.1, arm: 1.0, leg: 1.0, head: 1.12, hand: 1.3, jaw: 0.85, neck: 0.95,
    hair: 'fedora', boots: false, belt: false, tuck: true, top: 'longsleeve', shirtFab: 'cloth', outer: true, outerKind: 'longcoat', outerFab: 'cloth', openFront: 0.2, flashCoat: true, coatHem: 0.06, bottom: 'briefs', pantsFab: 'dirty',
    colors: { skin: 0xe6cbbf, shirt: 0xcfc8b4, pants: 0xf4efdc, shoes: 0x2a1e16, hair: 0x2e241c, accent: 0x5a4a34, outer: 0x8a7652, hat: 0x5c4a34, band: 0x2a2018, belt: 0x6a5a40 } },
  // bosses
  { name: 'foreman', fig: { waist: 0.88, hip: 0.86 }, shoulders: 2.48, heads: 7.3, skull: { w: 1.0, h: 0.96, slope: 0.7, temple: 0.95, chin: 1.05 }, recede: 0.22, face: { noseW: 1.3, noseLen: 1.15, noseProj: 1.1, hook: 0.3, bags: 1.2, jowl: 1.0, naso: 1.6, brow: 1.3, browThick: 0.075, browArch: 0.03, cheek: 0.8, jawAng: 1.2, ear: 1.15, lidUp: 0.22 }, paint: { age: 1, ruddy: 0.6, stubble: 0.8, browColor: [0.55, 0.53, 0.5], beardColor: [0.42, 0.39, 0.35], iris: [0.35, 0.4, 0.45], hairline: true },
    stubble: true, frown: true, moustache: 'thick', scale: 1.34, width: 1.6, chest: 1.25, sw: 0.25, hw: 0.11, arm: 1.4, leg: 1.0, head: 1.04, hand: 1.45, jaw: 1.35, neck: 1.3, hair: 'hardhat', boots: true, gloves: true, belt: true,
    top: 'longsleeve', shirtFab: 'cloth', outer: true, outerKind: 'hivis', outerFab: 'cloth', openFront: 0.3, bottom: 'cargo', pantsFab: 'denim', kneepads: true,
    colors: { skin: 0xa8704a, shirt: 0x3a4a60, pants: 0x30343a, shoes: 0x3a2410, hair: 0x2a2a2a, accent: 0xe0b020, outer: 0xf08a10, helmet: 0xf0c020, glove: 0x8a6a40, belt: 0x141010, pad: 0x202020 } },
  { name: 'matron', fig: { waist: 0.78, hip: 1.1, bust: 0.7 }, neckShort: 0.01, shoulders: 1.86, heads: 7.5, skull: { w: 0.95, h: 1.02, temple: 0.93, cheek: 1.02, chin: 0.82, slope: 0.3 }, adam: false, face: { eyeR: 0.17, tilt: 0.12, noseLen: 1.1, noseW: 0.85, hook: 0.6, noseProj: 1.1, cheek: 1.4, hollow: 0.7, lipL: 1.05, mw: 0.24, jawAng: 0.8, chinW: 0.8, brow: 0.8, browThick: 0.035, browArch: 0.08, browTilt: 0.06, bags: 0.4, naso: 0.9 }, paint: { age: 0.55, liner: 0.9, eyeShadow: [0.32, 0.1, 0.35], eyeShadowAmt: 0.75, rouge: [0.7, 0.25, 0.3], mole: [-0.3, -0.48], browColor: [0.5, 0.5, 0.56], hairline: true },
    frown: true, scale: 1.2, width: 1.2, chest: 1.05, sw: 0.21, hw: 0.105, arm: 1.1, head: 1.1, jaw: 0.85, nose: 0.9, hair: 'long', pads: true, padMat: 'outer', boots: true, belt: true, lip: 0x901838,
    top: 'longsleeve', shirtFab: 'cloth', outer: true, outerKind: 'longcoat', outerFab: 'leather', openFront: 0.35, bottom: 'tight', pantsFab: 'leather', hairRoot: [0, 0.08, -0.12], hairB: [0, -0.16, -0.02],
    colors: { skin: 0xe8c0a0, shirt: 0x2a1a2a, pants: 0x1a1a24, shoes: 0x500a28, hair: 0xd0d0e0, accent: 0xe0d060, outer: 0x6a1a5a, belt: 0x201018 }, eyes: 0xe02060 },
  { name: 'ringmaster', shoulders: 2.2, heads: 7.5, skull: { d: 1.03, chinZ: 1.05, slope: 0.4 }, recede: 0.18, face: { noseLen: 1.1, noseProj: 1.1, tipUp: -0.5, cheek: 1.2, jowl: 0.5, chin: 1.2, cleft: 0.4, browThick: 0.06, browArch: 0.08, browTilt: 0.04, lidUp: 0.26, mw: 0.26, naso: 1.2 }, paint: { age: 0.5, rouge: [0.75, 0.3, 0.3], ruddy: 0.3, shadow: 0.25, iris: [0.2, 0.3, 0.15], hairline: true },
    scale: 1.14, width: 1.1, sw: 0.215, arm: 1.05, head: 1.12, jaw: 1.1, moustache: 'handlebar', hair: 'tophat', belt: false, boots: true, pads: true, padMat: 'buckle',
    top: 'longsleeve', shirtFab: 'cloth', outer: true, outerKind: 'tailcoat', outerFab: 'cloth', openFront: 0.32, bottom: 'tight', pantsFab: 'cloth',
    colors: { skin: 0xe0b890, shirt: 0xf0ece0, pants: 0xe8e4d8, shoes: 0x0a0a0a, hair: 0x1a1a1a, accent: 0xe8c840, outer: 0xb01a28, hat: 0x141414, band: 0xb01a28 } },
  { name: 'colossus', fig: { waist: 0.9, hip: 0.88 }, shoulders: 2.6, heads: 7.25, skull: { w: 1.0, h: 0.95, slope: 1, chin: 1.25, chinZ: 1.06, occ: 0.92 }, face: { brow: 2, browThick: 0.08, eyeR: 0.15, socket: 1.5, noseW: 1.3, crook: 0.5, jawAng: 2, chin: 1.6, chinW: 1.2, cheek: 1.3, ear: 0.9, cauli: 0.6, mw: 0.26, lipU: 0.8, lipL: 0.9 }, paint: { age: 0.4, browSparse: 0.6, scars: [[0.15, 0.42, 0.35, -0.3, 0.014, true], [-0.1, -0.45, -0.25, -0.75, 0.012, true], [-0.6, 0.1, -0.35, -0.2, 0.012, false]] }, glowEyes: true,
    scar: true, frown: true, scale: 1.62, width: 1.7, chest: 1.2, sw: 0.27, hw: 0.115, arm: 1.5, leg: 1.0, head: 1.0, hand: 1.5, jaw: 1.5, neck: 1.5, hair: 'helmet', pads: true, padMat: 'metal', armor: true, bracers: true, gloves: true, boots: true, belt: true,
    top: 'longsleeve', shirtFab: 'leather', bottom: 'cargo', pantsFab: 'leather',
    colors: { skin: 0x8a9696, shirt: 0x5a4030, pants: 0x3e3c40, shoes: 0x1a1612, hair: 0x6a7a8a, accent: 0x40c0d0, metal: 0xa0acb8, helmet: 0x8a96a2, glove: 0x4a3426, belt: 0x2a1c14, pad: 0x9aa6b2 }, eyes: 0x40e0ff },
  // Arthur: a 1950s greaser. Black leather jacket over a white tee, turned-up blue jeans over black boots, a tall glossy pompadour
  { name: 'arthur', shoulders: 2.28, heads: 7.45, skull: { chinZ: 1.04, slope: 0.4, chin: 1.08 }, face: { jawAng: 1.35, chin: 1.2, chinW: 1.05, cleft: 0.55, brow: 1.15, browThick: 0.062, browArch: 0.07, browTilt: -0.03, cheek: 1.2, hollow: 0.35, noseLen: 1.02, noseW: 0.95, noseProj: 1.1, lipU: 0.75, lipL: 0.85, mw: 0.25, tilt: 0.03, lidUp: 0.23, socket: 1.1 },
    paint: { iris: [0.2, 0.34, 0.55], shadow: 0.35, stubble: 0.25, hairline: true, browColor: [0.035, 0.03, 0.028], scars: [[0.52, 0.42, 0.62, 0.3, 0.008, false]] },
    scale: 1.12, width: 1.25, chest: 1.12, sw: 0.228, hw: 0.105, arm: 1.25, leg: 1.1, head: 1.08, hand: 1.35, jaw: 1.25, neck: 1.15, hair: 'pompadour', pomade: true, boots: true, belt: true, cuffs: true,
    top: 'tee', sleeves: 'short', outer: true, outerKind: 'jacket', outerFab: 'leather', openFront: 0.42, bottom: 'jeans', pantsFab: 'denim',
    colors: { skin: 0xd6a47c, shirt: 0xf0eee8, pants: 0x274a86, cuff: 0x7d98c4, shoes: 0x0b0b0c, hair: 0x0b0907, accent: 0x111111, outer: 0x0d0d0f, belt: 0x0f0d0c } },
];
const only = process.argv.slice(2);
for (const s of SPECS) if (!only.length || only.includes(s.name)) emit(s);
