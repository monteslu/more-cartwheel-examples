// Generates the five fighters as skinned glb files (one bone layout, per-fighter proportions and outfits) into
// assets/models/. Run after make-textures.mjs:
//   node tools/make-characters.mjs [name ...]
// Facing is +Z in the model, +X is the fighter's left. The game poses every bone itself from the simulation (chars.c),
// so the files carry no clips: only the rest skeleton, the skinned meshes and their materials.
// Bones the game drives with springs (HairA, HairB, CoatL, CoatR, Belly) and the finger bones (three joints per finger, two per thumb,
// curled into a fist or opened by the pose) are part of the same skeleton. A long coat's skirt hangs on its own bone
// chains (Skirt<chain>_<bone>, five chains of three bones from the hips to the hem, each ending in an _end bone), which
// the engine's SpringBone3D moves in skirt mode (chars.c): the cloth is weighted across the two nearest chains and down
// along them, nothing on the thighs.
// The skeleton matches the joint layout the simulation's hitboxes were tuned against (the old chars.c REST table):
// arm and leg joint positions, shoulder width and hip width per fighter are the same numbers.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Glb } from './gltf-writer.mjs';
import { SkinMesh, add, sub, mul, norm, cross, dot } from './charmesh.mjs';
import { faceSkin, bake } from './make-textures.mjs';
import { buildHead, faceBones, FACE_BONES, eyePixel, faceLayout, faceSkinFrame, headSection, faceTargets, FACE_TARGETS, lipMasks } from './facemesh.mjs';
import { writeSet } from './texlib.mjs';

const CARD_INWARD = process.env.FIGHTER_CARD_WINDING === 'inward';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models');
mkdirSync(OUT, { recursive: true });

// ── the skeleton ──
// The spectators use only the first two joints per finger.
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
// [across the palm (z), knuckle below the wrist, first length, second length, radius]
const FING = [[0.027, -0.090, 0.040, 0.046, 0.0098], [0.009, -0.094, 0.045, 0.050, 0.0102], [-0.009, -0.092, 0.042, 0.047, 0.0096], [-0.026, -0.086, 0.033, 0.037, 0.0086]];
// The mobile thumb joint sits just beyond the fleshy pad. Keep mesh
// and skeleton origins together as the hand changes scale.
const thumbOffset = (sx,s,lod) => lod ? [-sx*.012*s,-.028*s,.03*s] : [-sx*.014*s,-.045*s,.033*s];
const FINGER_BONES = [], FINGER_PARENT = {};
for (const sd of ['L', 'R']) { for (const f of FINGERS) { FINGER_BONES.push(f + '1' + sd, f + '2' + sd); FINGER_PARENT[f + '1' + sd] = 'Hand' + sd; FINGER_PARENT[f + '2' + sd] = f + '1' + sd; } FINGER_BONES.push('Thumb' + sd, 'Thumb2' + sd); FINGER_PARENT['Thumb' + sd] = 'Hand' + sd; FINGER_PARENT['Thumb2' + sd] = 'Thumb' + sd; }
const BONE_NAMES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArmL', 'LowerArmL', 'HandL', 'UpperArmR', 'LowerArmR', 'HandR',
  'UpperLegL', 'LowerLegL', 'FootL', 'UpperLegR', 'LowerLegR', 'FootR', 'Belly', 'HairA', 'HairB', 'CoatL', 'CoatR',
  ...FINGER_BONES, ...FACE_BONES];
const PARENT = { Hips: -1, Spine: 'Hips', Chest: 'Spine', Neck: 'Chest', Head: 'Neck', UpperArmL: 'Chest', LowerArmL: 'UpperArmL', HandL: 'LowerArmL',
  UpperArmR: 'Chest', LowerArmR: 'UpperArmR', HandR: 'LowerArmR', UpperLegL: 'Hips', LowerLegL: 'UpperLegL', FootL: 'LowerLegL',
  UpperLegR: 'Hips', LowerLegR: 'UpperLegR', FootR: 'LowerLegR', Belly: 'Spine', HairA: 'Head', HairB: 'HairA', CoatL: 'Hips', CoatR: 'Hips',
  ...FINGER_PARENT,
  Jaw: 'Head', LidL: 'Head', LidR: 'Head', BrowL: 'Head', BrowR: 'Head', EyeL: 'Head', EyeR: 'Head' };
// a long coat's skirt chains (only a fighter in a long coat has them): chain 0 is the left front edge, round the back to
// chain SKIRT_CHAINS - 1 at the right front edge
export const SKIRT_CHAINS = 5, SKIRT_BONES = 3;
const SKIRT_NAMES = [], SKIRT_PARENT = {};
for (let i = 0; i < SKIRT_CHAINS; i++) for (let j = 0; j <= SKIRT_BONES; j++) {
  const n = 'Skirt' + i + (j < SKIRT_BONES ? '_' + j : '_end');
  SKIRT_NAMES.push(n); SKIRT_PARENT[n] = j ? SKIRT_NAMES[SKIRT_NAMES.length - 2] : 'Hips';
}
Object.assign(PARENT, SKIRT_PARENT);
const BI = Object.fromEntries([...BONE_NAMES, ...SKIRT_NAMES].map((n, i) => [n, i]));
const SKIRT_AT = new Map(); // fighter name -> world position of each skirt bone (build() measures the coat)
// Only Grit exposes the full shoulder. His extra joints share the
// upper arm pivots without changing the roster's common bone indices.
const CAPS = ['UpperArmCapL','UpperArmCapR'];
for (const name of CAPS) PARENT[name] = 'Chest';
// Two articulated obi tails. Their pivots come from the knot and
// the measured hang of each strip, like the long coat panels.
const OBI_AT = {};
const OBI = ['ObiL','ObiMidL','ObiEndL','ObiR','ObiMidR','ObiEndR'];
OBI.forEach((name,i)=>{
  BI[name] = BONE_NAMES.length+i;
  PARENT[name] = i%3 ? OBI[i-1] : 'Hips';
});
// Append distal joints after the outfit-specific bones. Existing cloth,
// shoulder and spectator bone indices stay unchanged.
const TIPS = ['L','R'].flatMap(sd => FINGERS.map(f => {
  PARENT[f+'3'+sd] = f+'2'+sd;
  return f+'3'+sd;
}));
const bodyBones = sp => sp.name === 'bolt' && OBI_AT.ObiL ? [...BONE_NAMES,...OBI] :
  sp.name === 'grit' ? [...BONE_NAMES,...CAPS] :
  SKIRT_AT.has(sp.name) ? [...BONE_NAMES,...SKIRT_NAMES] : BONE_NAMES;

const bonesOf = sp => sp.lod ? bodyBones(sp) : [...bodyBones(sp),...TIPS];
const DIP = .58; // middle phalanx share of the length beyond the first bend

// joint heights (metres, before the fighter's height scale): the table the hitboxes were drawn against
const RY = { Hips: 0.95, Spine: 1.05, Chest: 1.28, Neck: 1.50, Head: 1.57, Sh: 1.43, El: 1.13, Wr: 0.86, Hip: 0.93, Kn: 0.50, An: 0.07 };
/** world positions of every bone, and translations relative to the parent */
function skeleton(sp) {
  const sc = sp.scale, sw = 0.2 * sp.shoulder, hw = 0.1 * (0.85 + 0.3 * sp.bulk), HS = sp.head ?? 1;
  const hand = sp.hand ?? 1;
  const hair = sp.hairRoot ?? [0, 0.17, -0.1];
  const world = {
    Hips: [0, RY.Hips * sc, 0], Spine: [0, RY.Spine * sc, 0], Chest: [0, RY.Chest * sc, 0], Neck: [0, RY.Neck * sc, 0], Head: [0, RY.Head * sc, 0],
    UpperArmL: [sw, RY.Sh * sc, 0], LowerArmL: [sw, RY.El * sc, 0], HandL: [sw, RY.Wr * sc, 0],
    UpperArmR: [-sw, RY.Sh * sc, 0], LowerArmR: [-sw, RY.El * sc, 0], HandR: [-sw, RY.Wr * sc, 0],
    UpperLegL: [hw, RY.Hip * sc, 0], LowerLegL: [hw, RY.Kn * sc, 0], FootL: [hw, RY.An * sc, 0],
    UpperLegR: [-hw, RY.Hip * sc, 0], LowerLegR: [-hw, RY.Kn * sc, 0], FootR: [-hw, RY.An * sc, 0],
  };
  world.Belly = add(world.Spine, [0, 0, 0.1]);
  world.HairA = add(world.Head, [hair[0], hair[1] * HS, hair[2] * HS]);
  world.HairB = add(world.HairA, sp.hairB ?? [0, -0.15, -0.03]);
  world.CoatL = add(world.Hips, [0.11, -0.04, -0.1]);
  world.CoatR = add(world.Hips, [-0.11, -0.04, -0.1]);
  for (const sd of ['L', 'R']) { // knuckles 9.5 cm below the wrist, the middle finger joint 4.5 cm further; the thumb root on the palm's front
    const sx = sd === 'L' ? 1 : -1, w = world['Hand' + sd];
    FINGERS.forEach((f, i) => { const [fz, ky, l1] = FING[i]; world[f + '1' + sd] = add(w, [-sx * 0.005 * hand, ky * hand, fz * hand]); world[f + '2' + sd] = add(world[f + '1' + sd], [0, -l1 * hand, 0.001 * hand]); });
    if (!sp.lod) FINGERS.forEach((f,i) => {
      world[f+'3'+sd] = add(world[f+'2'+sd], [0,-FING[i][3]*DIP*hand,.001*DIP*hand]);
    });
    world['Thumb' + sd] = add(w, thumbOffset(sx,hand,sp.lod));
    world['Thumb2' + sd] = add(world['Thumb' + sd], [-sx * 0.012 * hand, -0.03 * hand, 0.022 * hand]);
  }
  if (sp.name === 'grit') for (const side of ['L','R'])
    world['UpperArmCap'+side] = world['UpperArm'+side];
  if (sp.name === 'bolt') Object.assign(world,OBI_AT);
  faceBones(world, sp);
  const T = {};
  if (SKIRT_AT.has(sp.name)) Object.assign(world, SKIRT_AT.get(sp.name));
  for (const n of bonesOf(sp)) T[n] = PARENT[n] === -1 ? world[n] : sub(world[n], world[PARENT[n]]);
  return { T, world };
}
const lerp = (a, b, t) => a + (b - a) * t;
const EASE = { io: (u) => u * u * (3 - 2 * u) };
const PI = Math.PI;

// ── the body ────────────────────────────────────────────────────────────
const hexRaw = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const hex = (h) => hexRaw(h).map((c) => Math.pow(c, 2.2));
const TEX = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'textures');
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
const G = gauss;
// The fabric bunches into slanted ridges, each with a narrower valley.
// Fade across the tube so the crease trails off before wrapping around it.
const tuckFold = (height, angle, slope) => {
  const dy = height - slope * Math.sin(angle);
  return G(wrapA(angle), 1.34) * (G(dy, .018) - .57 * G(dy+.021, .013));
};
const wrapA = (a) => { a = ((a + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; return a; }; // -PI..PI
const FRONT = PI / 2, BACK = -PI / 2; // loft angles: +Z is the front
/** a soft fold pattern: narrow ridges at the given heights, stronger on one side (angle) */
const folds = (y, a, list) => { let m = 0; for (const [fy, amp, w, side, sw] of list) m += amp * gauss(y - fy, w) * (side == null ? 1 : 0.35 + 0.65 * gauss(wrapA(a - side), sw ?? 1.2)); return m; };
const noise1 = (x, s) => { const i = Math.floor(x), f = x - i, h = (n) => { let v = Math.imul(n ^ s, 0x27d4eb2d); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return (v >>> 0) / 4294967296; }; const u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u); };

function build(sp) {
  const m = new SkinMesh();
  if (sp.lod) m.lod = sp.lod;
  const { world } = skeleton(sp);
  const B = (n) => world[n];
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const W = sp.width ?? 1, AR = sp.arm ?? 1, LG = sp.leg ?? 1, HS = sp.head ?? 1, HN = sp.hand ?? 1.1, belly = sp.belly ?? 0, chest = sp.chest ?? 1, bust = sp.bust ?? 0, abs = sp.abs ?? 0;
  const sw = B("UpperArmL")[0], hw = B("UpperLegL")[0];
  const yH = B('Hips')[1], yS = B('Spine')[1], yC = B('Chest')[1], yN = B('Neck')[1], yHd = B('Head')[1];
  const ySh = B('UpperArmL')[1], yEl = B('LowerArmL')[1], yWr = B('HandL')[1];
  const yHip = B('UpperLegL')[1], yKn = B('LowerLegL')[1], yAn = B('FootL')[1];

  // ── skin weights by position ──
  const torsoW = (P, a) => {
    const y = P[1], ax = Math.abs(P[0]), sd = P[0] >= 0 ? 'L' : 'R';
    let w = [];
    const tHS = ss(yH + 0.02, yS + 0.04, y), tSC = ss(yS + 0.04, yC + 0.02, y), tCN = ss(yN - 0.03, yN + 0.04, y);
    w.push([BI.Hips, 1 - tHS], [BI.Spine, tHS * (1 - tSC)], [BI.Chest, tSC * (1 - tCN)], [BI.Neck, tCN]);
    // the belly moves with its spring bone
    if (belly > 0) { const kb = 0.85 * gauss(y - (yS - 0.02), 0.12) * Math.pow(Math.max(0, Math.sin(a)), 2); w = w.map(([b, x]) => [b, x * (1 - kb)]); w.push([BI.Belly, kb]); }
    // shoulders follow the arm a little; the seat follows the thighs a little
    const ka = (sp.lod ? .55 : sp.harness ? .09 : .29) * ss(sw - 0.08, sw + 0.02, ax) * ss(ySh - 0.12, ySh - 0.02, y) * (1 - ss(ySh + 0.05, ySh + 0.1, y) * 0.5);
    if (ka > 0) { w = w.map(([b, x]) => [b, x * (1 - ka)]); w.push([BI['UpperArm' + sd], ka]); }
    const kl = 0.45 * ss(yHip + 0.05, yHip - 0.08, y) * ss(0.02, 0.1, ax);
    if (kl > 0) { w = w.map(([b, x]) => [b, x * (1 - kl)]); w.push([BI['UpperLeg' + sd], kl]); }
    return w;
  };
  const armW = (P) => {
    const y = P[1], sd = P[0] >= 0 ? 'L' : 'R';
    // Give the deltoid to the upper arm, with a small chest influence
    // only on its inner surface. Keep the point of the elbow on the ulna.
    const inside = ss(sw+.025,sw-.065,Math.abs(P[0]));
    const socket = sp.lod ? ss(ySh-.09,ySh+.06,y)*inside :
      ss(ySh-.102,ySh+.044,y) * (.39+.61*inside);
    const pivot = yEl + .028 * ss(0,-.048,P[2]);
    const a = contour ? 1-.66*socket : ss(ySh+.07,ySh-.05,y);
    const b = contour ? ss(pivot + .045, pivot - .045, y) : ss(yEl+.04,yEl-.04,y), c = ss(yWr + 0.03, yWr - 0.02, y);
    return [[BI.Chest, 1 - a], [BI['UpperArm' + sd], a * (1 - b)], [BI['LowerArm' + sd], a * b * (1 - c)], [BI['Hand' + sd], a * b * c]];
  };
  const legW = (P) => {
    const y = P[1], sd = P[0] >= 0 ? 'L' : 'R';
    // Weight the kneecap across a longer span than the inside crease.
    const d = contour ? .035 + .052*ss(0,.062,P[2]) : .05;
    const a = ss(yHip + 0.07, yHip - 0.08, y), b = ss(yKn+d,yKn-d,y), c = ss(yAn + 0.06, yAn + 0.0, y);
    return [[BI.Hips, 1 - a], [BI['UpperLeg' + sd], a * (1 - b)], [BI['LowerLeg' + sd], a * b * (1 - c)], [BI['Foot' + sd], a * b * c]];
  };
  const headW = (P) => { const t = ss(yHd - 0.02, yHd + 0.05, P[1]); return [[BI.Neck, 1 - t], [BI.Head, t]]; };
  const tailW = (P) => { // coat skirts: hips at the waist, the spring bones toward the hem, a share of the thigh
    const y = P[1], sd = P[0] >= 0 ? 'L' : 'R', t = ss(yH - 0.02, yKn + 0.05, y), back = P[2] < 0 ? 1 : 0.3;
    return [[BI.Hips, 1 - t], [BI['Coat' + sd], t * 0.75 * back], [BI['UpperLeg' + sd], t * (1 - 0.75 * back)]];
  };

  // ── the torso: rings from the crotch to the neck; pecs, glutes, belly, shoulder mass by angle ──
  const bw = 0.78 + 0.22 * W, bd = 0.85 + 0.15 * W, sws = sw / 0.2;
  // [y, half width, half depth, z offset, superellipse]
  const PROF = [[yHip - 0.08, 0.04, 0.045, 0, 2], [yHip - 0.05, 0.13, 0.095, 0, 2.2], [yHip, 0.172, 0.115, -0.005, 2.4], [yHip + 0.06, 0.18, 0.122, -0.008, 2.5],
    [yH + 0.07, 0.168, 0.112, -0.004, 2.5], [yS + 0.03, 0.152, 0.104, 0, 2.5], [yS + 0.11, 0.165, 0.112, 0.004, 2.6], [yC + 0.02, 0.19, 0.124, 0.008, 2.7],
    [yC + 0.09, 0.2, 0.13, 0.008, 2.8], [ySh - 0.05, 0.205, 0.124, 0.002, 3.0], [ySh, 0.185, 0.11, -0.004, 3.2], [ySh + 0.04, 0.145, 0.094, -0.01, 3.0],
    [yN + 0.0, 0.085, 0.068, -0.012, 2.4], [yN + 0.035, 0.064, 0.062, -0.01, 2.2]];
  for (let i = 1; i < PROF.length; i++) if (PROF[i][0] < PROF[i - 1][0] + 0.008) PROF[i][0] = PROF[i - 1][0] + 0.008; // the fighters' joints sit closer than the profile assumes
  const hipK = sp.hips ?? 1; for (const p of PROF) if (p[0] < yS) { p[1] *= hipK; }
  // trapezius: a power build's traps slope from the neck to the shoulders (a strong neck) instead of a
  // flat shoulder line with the neck standing on it as a post
  const contour = {
    // rib width, chest depth, waist width, waist depth
    bolt: [1.05, 1.09, .92, .94], grit: [1.045, 1.075, 1.063, 1.085],
    vex: [.98, 1.01, .87, .89], mara: [1.01, 1.02, .85, .91],
    tempo: [1.055, 1.045, .91, .91]
  }[sp.name] ?? (sp.lod ? [1.01,1,sp.bust ? .87 : .96,.96] : null);
  if (contour) for (const p of PROF) {
    const rib = ss(yS+.03, yC+.04, p[0]) * ss(yN+.01,ySh-.02,p[0]);
    const waist = gauss(p[0]-(yS+.03),.112);
    p[1] *= 1 + (contour[0]-1)*rib + (contour[2]-1)*waist;
    p[2] *= 1 + (contour[1]-1)*rib + (contour[3]-1)*waist;
  }
  const traps = sp.traps ?? 0; if (traps) { PROF[11][1] *= 1 + 0.6 * traps; PROF[11][2] *= 1 + 0.3 * traps; PROF[12][1] *= 1 + 0.45 * traps; PROF[12][2] *= 1 + 0.2 * traps; PROF[13][1] *= 1 + 0.25 * traps; }
  // Blend the upper trapezius into the narrower neck shaft.
  if (contour) {
    PROF[13][1] = .055 * (sp.neck ?? 1) / sws;
    PROF[13][2] = .051 * (sp.neck ?? 1) / bd;
  }
  if (sp.harness) {
    // Stop the chest inside the shoulder socket. The upper arm forms
    // the outside silhouette even when the guard pulls both arms up.
    PROF[7][1] = .196;
    PROF[8][1] = .184;
    PROF[8][2] += .009;
    PROF[9][2] += .008;
    PROF[9][1] = .176;
    PROF[10][1] = .153;
    PROF[11][1] = .139;
    PROF[11][2] = .09;
    PROF[12][1] = .097;
    for (let i=8;i<=12;i++) PROF[i][4] = 2.25;
  }
  const prof = (y) => { // interpolate the profile at y
    let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < y) i++;
    const A = PROF[i], Bq = PROF[i + 1], t = EASE.io(Math.max(0, Math.min(1, (y - A[0]) / (Bq[0] - A[0]))));
    if (!contour || y < yC || y >= Bq[0]) return A.map((v,k) => lerp(v,Bq[k],t));
    // The shoulder has a continuous slope into the trapezius. Easing
    // every sample to a horizontal tangent made a stack of ridges.
    const prev=PROF[i-1], next=PROF[Math.min(i+2, PROF.length-1)];
    const dt=Bq[0]-A[0], u=(y-A[0])/dt;
    return A.map((v,k)=>{
      const m0=(Bq[k]-prev[k])/(Bq[0]-prev[0]);
      const m1=(next[k]-A[k])/(next[0]-A[0]);
      return lerp(v,Bq[k],u*u*(3-2*u)) + dt*u*(1-u)*((1-u)*m0-u*m1);
    });
  };
  const torsoMod = (y, extra = 0, foldList = null) => (a) => {
    let k = 1 + extra;
    const s = Math.sin(a), c = Math.cos(a);
    const front = Math.max(0, s), back = Math.max(0, -s);
    { const yp = yC + 0.07, pv = y < yp ? gauss(y - yp, 0.028) : gauss(y - yp, 0.075); k += 0.085 * chest * pv * (gauss(wrapA(a - (FRONT - 0.5)), 0.42) + gauss(wrapA(a - (FRONT + 0.5)), 0.42)); } // pecs: a shelf with a crisp lower edge
    k -= 0.018 * (chest - 0.8) * gauss(wrapA(a - FRONT), 0.07) * gauss(y - (yC + 0.06), 0.07); // the sternum line between them
    k += 0.08 * gauss(y - (yHip + 0.03), 0.06) * (gauss(wrapA(a - (BACK - 0.5)), 0.5) + gauss(wrapA(a - (BACK + 0.5)), 0.5)); // seat
    k += belly * 0.3 * gauss(y - (yS - 0.01), 0.1) * Math.pow(front, 2.5); // belly
    k += 0.05 * gauss(y - (yC + 0.03), 0.07) * Math.pow(Math.abs(c), 3); // lats
    k -= 0.025 * gauss(y - yC, 0.15) * gauss(wrapA(a - BACK), 0.18); // the spine groove
    if (bust) k += bust * 0.16 * gauss(y - (yC + 0.035), 0.055) * (gauss(wrapA(a - (FRONT - 0.42)), 0.32) + gauss(wrapA(a - (FRONT + 0.42)), 0.32));
    if (abs) { const f = gauss(wrapA(a - FRONT), 0.42), band = y > yH - 0.02 && y < yC - 0.03 ? Math.pow(Math.abs(Math.sin((y - yH) / (yC - yH) * PI * 3.2)), 0.6) : 0; k += abs * 0.018 * f * band - abs * 0.012 * gauss(wrapA(a - FRONT), 0.05) * ss(yH, yS, y) * ss(yC, yC - 0.05, y); }
    if (contour) {
      const side = Math.abs(wrapA(a - FRONT));
      // Collarbone, clavicular head of the pecs and obliques.
      k += .055 * gauss(y - ySh - .011 + .032*side, .014) * gauss(side-.55, .52);
      k -= .04 * gauss(y - yC - .018, .016) * gauss(side-.43, .45);
      k += .053 * gauss(y - yC + .08, .106) * gauss(side-.83, .235);
      k -= .034 * gauss(y - yC, .15) * gauss(side, .105);
      if (sp.name === 'grit') for (const d of [-.037, -.113, -.183])
        k += .074 * gauss(y - yC - d,.033) * gauss(side-.255,.19);
    }
    if (sp.harness) k -= .157 * gauss(y-ySh+.134,.088) * Math.pow(Math.abs(c),5);
    if (foldList) k += folds(y, a, foldList);
    return k;
  };
  // below the ribs the width follows the build; from the chest up it follows the shoulders, so arms never sink into it
  const ringAt = (y, k = 1, kz = 1, add = 0, mod = null) => { const p = prof(y); const u = ss(yS + 0.05, yC + 0.06, y); const wk = lerp(bw, sws * (0.92 + 0.08 * chest), u); return { c: [0, y, p[3]], U: X, V: Z, ru: p[1] * wk * k + add, rv: p[2] * bd * (1 + (chest - 1) * 0.6 * u) * kz + add, e: p[4], mod }; };
  const ys = (y0, y1, step = 0.025) => { const n = Math.max(1, Math.round((y1 - y0) / step)), r = []; for (let i = 0; i <= n; i++) r.push(y0 + ((y1 - y0) * i) / n); return r; };

  const top = sp.top ?? 'tee', bottom = sp.bottom ?? 'jeans';
  const waist = yH + 0.06; // where trousers end and the top begins
  const shirtMat = sp.shirtMat ?? 'shirt';
  const tuck = sp.tuck ?? false;
  // trousers over the pelvis
  const pantsFolds = [[waist - 0.03, 0.02, 0.012, FRONT, 1.0], [yHip - 0.02, 0.025, 0.015, FRONT, 0.6]];
  m.loft(bottom === 'none' ? 'skin' : 'pants', ys(PROF[0][0], waist).map((y) => ringAt(y, 1.04, 1.05, 0.006, torsoMod(y, 0, pantsFolds))), { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
  // the upper body: a shirt from the waist up (bare skin for none), with a hem that flares and waist folds
  const shirtTop = top === 'tank' ? ySh - 0.02 : yN + 0.0;
  const hemY = tuck ? waist : waist - 0.06;
  const shirtFolds = [[hemY + 0.06, 0.018, 0.012, FRONT, 1.2], [hemY + 0.12, 0.014, 0.012, FRONT + 0.6, 0.6], [hemY + 0.1, 0.012, 0.012, FRONT - 0.7, 0.6], [yC - 0.02, 0.01, 0.015, null]];
  const nr = 0.064 * (0.85 + 0.15 * W) * (sp.neck ?? 1);
  // up into the head, kept inside the jaw and the back of the skull (a thick neck must not swallow the face)
  const LH = faceLayout(world.Head, sp), yNT = LH.yE - (sp.lod ? .075 : .04) * LH.HS * LH.Fl;
  const neckR = (y) => {
    if (!sp.lod) {
      // The lower skull narrows to the chin in front of the throat.
      // Carry the nape behind the jaw all the way into the cranium.
      const t = ss(yN-.014,yHd+.019,y), inset = ss(yHd+.016,yNT,y);
      const r = nr * lerp(1.02,.79,t) * (1-.24*inset);
      return [r,r*(.93+.09*t),lerp(-.017,-.011,t)];
    }
    const S = headSection(LH,y), k = ss(LH.yE-.124*LH.HS,LH.yE-.083*LH.HS,y);
    return [Math.min(nr*(1+.08*ss(yN+.03,yN-.02,y)),lerp(1,.9*S.w/nr,k)*nr),
      Math.min(nr*.95,lerp(nr*.95,.72*S.d,k)),lerp(-.008,S.cz-.2*S.d,k)];
  };
  // On a bare chest the trapezius and neck share a continuous skin.
  // Intersecting cylinders left a dark collar when the head turned.
  const bareNeck = (sp.harness || sp.headband) && top === 'none';
  const throat = (y) => {
    const base = ringAt(yN-.017,1,1,0,torsoMod(yN-.017));
    const t = 1 - (1 - Math.min(1,(y-base.c[1])/.081))**2;
    const [width, depth, z] = neckR(y);
    return { c:[0, y, lerp(base.c[2], z, t)], U:X, V:Z,
      ru:lerp(base.ru, width, t), rv:lerp(base.rv, depth, t), e:lerp(base.e, 2.2, t),
      mod:a => lerp(base.mod(a), 1 + .042 * gauss(wrapA(a-FRONT),.32) +
        .074 * gauss(Math.abs(wrapA(a-FRONT))-.37-1.02*ss(yN,yNT,y),.23), t) };
  };
  // Unwrap around the neck axis, with the throat at u=.25. Keep the
  // scale through the clavicle constant as the ring radius changes.
  const torsoUV = sp.lod ? undefined : (p,k,j,n) => [j/n, .76 + 1.22*(p[1]-yN)];
  const joinedArms = sp.name === 'grit';
  const halfOpening = 4, openingHeight = 18;
  const perimeter = 2 * (2*halfOpening + openingHeight);
  let shoulderEdge;
  if (bareNeck) {
    const rings = ys(waist - .01, yN-.017, .009).map(y => ringAt(y, 1, 1, 0, torsoMod(y)));
    rings.push(...ys(yN-.017,yNT,.006).slice(1).map(throat));
    // Leave an opening on each side for the exposed deltoids. Walk
    // clockwise from the top of the opening to the front, pit and back.
    const first = rings.findIndex(r => r.c[1] >= ySh-.134);
    const last = first + openingHeight, base = m.group('skin').pos.length/3;
    shoulderEdge = (sx,j) => {
      // Reflect the front half of the loop across the torso's side seam.
      const front = j <= perimeter/2;
      const t = front ? j : perimeter-j;
      const col = Math.min(t, halfOpening, perimeter/2-t) * (front ? 1 : -1);
      const row = last - Math.min(openingHeight, Math.max(0,t-halfOpening));
      return base + row*33 + ((sx>0 ? 32+col : 16-col)%32);
    };
    m.loft('skin', rings, {n:32, uvFn:torsoUV,
      skipQuad:joinedArms ? (k,j) => k>=first && k<last && (j+halfOpening)%16<2*halfOpening : undefined,
      weights:(k,p,a) => p[1] < yN+.04 ? torsoW(p,a) : headW(p), tile:.5});
  } else if (top === 'none') m.loft('skin', ys(waist - 0.01, yN + 0.035, contour ? .013 : .025).map((y) => ringAt(y, 1, 1, 0, torsoMod(y))), { n: 32, uvFn:torsoUV, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
  else {
    const rings = ys(hemY, shirtTop, contour ? .012 : .025).map((y) => ringAt(y, 1.05, 1.06, 0.01, torsoMod(y, 0, shirtFolds)));
    // Allow for the thighs passing under an untucked shirt as the
    // spectator shifts weight. Keep the side seam clear of both legs.
    if (sp.lod && !tuck && !sp.outer) for (const ring of rings) {
      const flare = ss(hemY+.128,hemY,ring.c[1]);
      ring.ru += .013*flare;
      ring.rv += .009*flare;
    }
    rings.unshift({ ...ringAt(hemY, 1.08, 1.1, 0.012, torsoMod(hemY)), c: [0, hemY - 0.005, prof(hemY)[3]] });
    if (sp.lod && !tuck && !sp.outer) {
      rings[0].ru = rings[1].ru + .003;
      rings[0].rv = rings[1].rv + .002;
    }
    // Tuck the track shirt under the yoke while retaining the full
    // undershirt around the ribs. Follow the same bend as the zipper.
    const track = sp.outerKind === 'track';
    if (track) for (const r of rings) {
      const tuck = ss(ySh-.112,ySh+.018,r.c[1]);
      r.ru *= 1-.22*tuck;
      r.rv *= 1-.065*tuck;
    }
    // Tuck the tank under the sleeve and end the neckline facing
    // inside each lapel. Keep the full rib cage below the armholes.
    const lining = sp.outerKind === 'longcoat';
    const panel = .68;
    if (lining) for (const r of rings) {
      // Match the narrowing of the coat at the shoulder seam.
      const t=ss(yC-.04,ySh-.06,r.c[1]);
      r.ru=lerp(r.ru,Math.min(r.ru,sw-.006),t);
    }
    m.loft(shirtMat, rings, { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
    if (top === 'tank') { // straps over the shoulders and skin above
      m.loft('skin', ys(shirtTop - 0.02, yN + 0.035).map((y) => ringAt(y, 1, 1, 0, torsoMod(y))), { n: 32, uvFn:torsoUV, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
      if (contour) {
        // Tailor the shirt up the sternum to a split neckline. Use the
        // same rib profile and bone weights as the layer below it.
        const hem = ys(shirtTop-.026, yN+.003, .009).map(y=>{
          const cut = ss(shirtTop,yN,y) * (sp.name === 'vex' ? .58 : .82);
          return {...ringAt(y,1.055,1.065,.014,torsoMod(y)),arc:[FRONT+cut,FRONT+2*PI-cut]};
        });
        if (!lining) m.loft(shirtMat,hem,{n:34,weights:(k,p,a)=>torsoW(p,a),tile:.4});
        for (const dir of [1,-1]) {
          if (lining) {
            const facing=hem.map(r=>{
              const cut=Math.min(panel-.002,r.arc[0]-FRONT);
              const arc=dir===1 ? [FRONT+cut,FRONT+panel] : [FRONT-panel,FRONT-cut];
              return {...r,ru:Math.min(r.ru,sw-.006),arc};
            });
            m.loft(shirtMat,facing,{n:8,arc:facing[0].arc,weights:(k,p,a)=>torsoW(p,a),tile:.4});
          }
          const seam = hem.filter(r=>r.c[1]>=shirtTop-.007).map(r=>{
            const a=dir===1?r.arc[0]:r.arc[1];
            return {...r,ru:r.ru+.005,rv:r.rv+.005,arc:[a-.062,a+.062]};
          });
          m.loft(sp.name==='vex'?'trim':'belt',seam,{n:4,weights:(k,p,a)=>torsoW(p,a),tile:.28});
        }
        const choker = ys(yN+.007, yN+.043,.009).map(y=>({
          c:[0,y,-.009],U:X,V:Z,ru:.072,rv:.068,e:2.24
        }));
        m.loft('belt',choker,{n:22,bone:BI.Neck,tile:.3});
        for (const offset of [.008,.04]) {
          const edge = [offset,offset+.003].map(h=>({
            c:[0,yN+h,-.009],U:X,V:Z,ru:.073,rv:.069,e:2.24
          }));
          m.loft(sp.name==='vex'?'trim':'metal',edge,{n:22,bone:BI.Neck,tile:.2});
        }
        m.ellipsoid(sp.name==='vex'?'glow':'metal',[0,yN+.025,.06],.014,.016,.006,
                    {steps:5,n:10,bone:BI.Neck});
      }
      if (!lining) for (const ac of [0.82, -0.82, PI - 0.82, -PI + 0.82]) // straps: front and back, left and right
        m.loft(shirtMat, ys(shirtTop - 0.03, ySh + 0.05, 0.012).map((y) => ringAt(y, 1, 1, 0.007, torsoMod(y))), { n: 3, arc: [ac - 0.11, ac + 0.11], weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    } else if (track) {
      const binding = [yN-.012,yN+.003,yN+.015].map(y=>ringAt(y,.86,.96,.01));
      m.loft(shirtMat,binding,{n:28,weights:(k,p,a)=>torsoW(p,a),tile:.3});
    } else { // a collar
      m.loft(shirtMat, [ringAt(yN - 0.005, 1.0, 1.0, 0.012), ringAt(yN + 0.025, 1.0, 1.0, 0.016), ringAt(yN + 0.04, 0.96, 0.96, 0.012)], { n: 24, weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    }
  }
  if (sp.obi) { // a wide cloth belt wrapped twice, a square knot at the front and two hanging ends
    const yb = waist - 0.035;
    m.loft('belt', ys(yb-.035,yb+.035,.012).map(y=>ringAt(y,1.20,1.23,.037)).map((r) => ({ ...r, mod: (a) => 1 + 0.012 * Math.sin(a * 9) })), { n: 36, weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    const zf = prof(yb)[2] * bd * 1.23 + 0.04 + prof(yb)[3];
    m.ellipsoid('belt', [0, yb, zf], 0.04, 0.036, 0.022, { bone: BI.Hips, steps: 5, n: 12, e: 2.6 });
    if (sp.name === 'bolt') for (const sd of [1,-1]) {
      const side = sd>0 ? 'L' : 'R';
      const root = 'Obi'+side, mid = 'ObiMid'+side;
      const length = sd>0 ? .224 : .181;
      const at = t => [sd*(.016+.069*t),yb-.012-length*t,zf+.047*t+.022*Math.sin(PI*t)];
      OBI_AT[root] = at(0);
      OBI_AT[mid] = at(.5);
      OBI_AT['ObiEnd'+side] = at(1);
      const ring = (t,trim) => {
        const a = sd*(.19+.36*t);
        return {c:at(t),U:[Math.cos(a),0,-Math.sin(a)],V:[Math.sin(a),0,Math.cos(a)],
          ru:.024+trim,rv:.0045+trim,e:5};
      };
      const weights = (k,p) => {
        const t = (yb-.012-p[1])/length;
        const bend = ss(.30,.68,t);
        const tie = 1-ss(0,.18,t);
        return [[BI.Hips,tie],[BI[root],(1-tie)*(1-bend)],[BI[mid],bend]];
      };
      const rows = ys(0,1,.08).map(t=>ring(t,0));
      rows.push({...ring(1.005,0),ru:.021,rv:.0001});
      m.loft('belt',rows,{n:12,weights,tile:.26});
      for (const t of [.84,.918])
        m.loft('band',[ring(t,.0014),ring(t+.04,.0014)],{n:12,weights,tile:.26});
    } else for (const sd of [1, -1]) m.capsule('belt', [sd * 0.02, yb - 0.02, zf], [sd * 0.07, yb - 0.24, zf + 0.025], 0.03, 0.026, { weights: (t) => [[BI.Hips, 1 - 0.6 * t], [BI['UpperLeg' + (sd > 0 ? 'L' : 'R')], 0.6 * t]], n: 10, caps: 2, rings: 5, ratio: 0.22, U: [1, 0, 0], V: [0, 0, 1] });
  }
  if (sp.harness) { // two leather straps crossing the chest and back with a metal ring where they meet
    // Cross on the breastbone, then keep the leather a constant width as
    // the shoulder turns over. Trace the outside of the trapezius at each
    // vertex. The front and back meet on top with identical skin weights.
    const yc = lerp(ySh, waist, .5);
    const fit = (y, offset) => {
      const r = y < yN-.017 ? ringAt(y,1,1,0,torsoMod(y)) : throat(y);
      return {...r,ru:r.ru+offset,rv:r.rv+offset};
    };
    for (const sd of [-1, 1]) {
      const height = ySh + .006;
      const offset = sd === 1 ? .013 : .009;
      for (const side of [FRONT, BACK]) {
        const rr = ys(waist, height, .009).map(y => {
          const u = (y - yc) / (ySh - yc);
          const a = side - Math.sign(side) * sd * u * .524;
          const w = .115 + .021 * Math.abs(u);
          return { ...fit(y,offset), arc: [a-w, a+w] };
        });
        const last = rr.at(-1);
        const section = (r, a) => r.ru * Math.abs(Math.cos(a)) ** (2 / r.e) * r.mod(a);
        for (let i = 1; i <= 14; i++) {
          const t = i / 14;
          const end = sd > 0 ? 0 : Math.sign(side) * PI;
          const arc = last.arc.map(a => lerp(a, end, t * t));
          // A radial offset adds too much height where the shoulder
          // flattens. Ease into a thin vertical clearance at the crest.
          const clearance = lerp(offset,.0025,ss(0,.91,t));
          const surface = (a, u) => {
            const x = section(last, lerp(...last.arc, u));
            let lo = height, hi = yN + .035;
            for (let j = 0; j < 12; j++) {
              const y = (lo + hi) / 2;
              if (section(fit(y,clearance), a) > x) lo = y;
              else hi = y;
            }
            const r = fit(lo,clearance);
            const z = r.c[2] + Math.sign(side) * r.rv * Math.abs(Math.sin(a)) ** (2 / r.e) * r.mod(a);
            return [sd*x, lo + .0015*t, z];
          };
          rr.push({ ...last, arc, surface, c: [0, height + .10*t, 0] });
        }
        m.loft('harness', rr, { n: 8, arc: rr[0].arc, weights: (k,p,a) => torsoW(p,a), tile: .26 });
      }
    }
    const r = ringAt(yc,1,1,.019,torsoMod(yc));
    m.ellipsoid('metal',[0,yc,r.c[2]+r.rv*r.mod(FRONT)],.046,.045,.015,
                {weights:(k,p)=>torsoW(p,FRONT),steps:6,n:14});
  }
  if (sp.champ) {
    // Sample a common waist section for the leather, turned rims and relief.
    // Polar angles start at the centre of the buckle and increase toward +X.
    const cy = waist-.012, r = ringAt(cy,1.08,1.1,.021);
    const at = (a,h,d) => {
      const x = Math.sin(a), z = Math.cos(a);
      const radius = (Math.abs(x/r.ru)**r.e + Math.abs(z/r.rv)**r.e)**(-1/r.e);
      // The top rolls back into the narrower abdomen above the trunks.
      const reach = radius+d-.019*ss(-.009,.053,h);
      return [x*reach,cy+h,r.c[2]+z*reach];
    };
    const weights = (k,p) => torsoW(p, Math.atan2(p[2]-r.c[2],p[0]));
    const band = (mat, profile) => m.loft(mat,profile.map(([h,d])=>({
      ...r, c:[0,cy+h,0], surface:a=>at(a,h,d)
    })),{n:64,weights,tile:.26});
    band('belt',[[-.057,-.013],[-.056,-.002],[-.05,.003],[0,.004],[.05,.003],[.055,-.002],[.048,-.034]]);
    for (const edge of [-1,1])
      band('metal',[-.003,0,.003].map((v,i)=>[edge*.044+v,i===1?.006:.003]));
    // Contour rings go from the outside bevel to the centre. Subdivide
    // the face as well so its centre follows the strap through a waist bend.
    function plate(a,w,h,side) {
      const layer = (mat,profile,n,shape) => m.loft(mat,profile.map(([scale,d])=>({
        ...r,c:at(a,0,d),surface:t=>{
          const [x,y] = shape(t);
          return at(a+w*scale*x,h*scale*y,d);
        }
      })),{n,weights,flip:false,uvFn:(p,k,j)=>[j/n,profile[k][0]*.43]});
      const oval = t => {
        const curve = x => Math.sign(x)*Math.abs(x)**.76;
        return [curve(Math.cos(t)),curve(Math.sin(t))];
      };
      layer('metal',[[1,-.002],[1,.009],[.945,.015],[.88,.015],[.84,.01]],32,oval);
      layer('harness',[[.86,.009],[.84,.011],[.58,.012],[.32,.013],[.01,.013]],32,oval);
      layer('buckle',[[.79,.011],[.765,.014],[.73,.011]],32,oval);
      // A five-point star with a raised ridge down each point.
      const star = t => {
        const angle = t+PI/2, radius = Math.cos(t*5)>0 ? 1 : .48;
        return [Math.cos(angle)*radius*(side ? .68 : .46),Math.sin(angle)*radius*.68];
      };
      layer('metal',[[1,.011],[.96,.017],[.52,.021],[.02,.026]],10,star);
      if (!side) for (const sign of [-1,1]) for (const y of [-.015,0,.015]) {
        const p = at(a+sign*.307,y,.014);
        m.ellipsoid('buckle',p,.005,.005,.005,{n:8,steps:4,weights});
      }
    }
    plate(0,.60,.078,false);
    for (const sign of [-1,1]) plate(sign*.94,.247,.046,true);
  } else if (sp.belt) {
    m.loft('belt', [ringAt(waist - 0.035, 1.07, 1.08, 0.016), ringAt(waist - 0.03, 1.09, 1.1, 0.02), ringAt(waist + 0.005, 1.09, 1.1, 0.02), ringAt(waist + 0.01, 1.07, 1.08, 0.016)], { n: 32, weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    const p = prof(waist - 0.012);
    m.ellipsoid('buckle', [0, waist - 0.012, p[2] * bd * 1.1 + 0.022 + p[3]], 0.032, 0.024, 0.008, { bone: BI.Hips, steps: 4, n: 10, e: 3 });
  }
  // open garments over the top: jackets, vests, coats (double sided, the front left open), armour plates
  const outer = sp.outer;
  if (outer) {
    const open = sp.openFront ?? 0.38, kind = sp.outerKind ?? 'jacket';
    const y0 = kind === 'gi' ? waist - 0.17 : kind === 'crop' ? yS + 0.07 : kind === 'vest' || kind === 'jacket' || kind === 'hivis' ? waist - 0.07 : waist - 0.02;
    const y1 = ySh + 0.04;
    // the shoulder seam: over the chest the garment's body ends where the sleeve hangs from the shoulder joint; wider, it
    // stood out past the sleeve as a padded ridge
    const shoulderSeam = (r, y) => { const cap = sw + 0.012, t = ss(yC - 0.04, ySh - 0.06, y); if (r.ru > cap) r.ru = lerp(r.ru, cap, t); return r; };
    const of = [[y0 + 0.08, 0.02, 0.014, FRONT, 0.8], [yC - 0.05, 0.016, 0.02, FRONT - 0.9, 0.5], [yC - 0.02, 0.016, 0.02, FRONT + 0.9, 0.5], [y0 + 0.2, 0.012, 0.015, BACK, 1]];
    if (kind === 'gi') { // a wrapped jacket: closed at the belt, opening into a V up to the neck, skirt over the hips, a thick lapel band along the opening
      const gf = [...of, [waist + 0.03, 0.03, 0.012, null], [waist - 0.03, 0.025, 0.014, null], [yC + 0.02, 0.02, 0.02, FRONT + 1.4, 0.4], [yC + 0.02, 0.02, 0.02, FRONT - 1.4, 0.4]];
      // the gi hangs from the shoulders and sits close under the belt: a hand's width of ease, not a padded shell
      const openAt = (y) => sp.lod ? (.32+open)*ss(yC-.04,yN+.005,y) :
        lerp(.025,open,ss(yC-.12,ySh,y)) + .19*ss(ySh,yN,y);
      const rr = ys(y0, ySh + 0.04, sp.lod ? .014 : .025).map((y) => { const yy = Math.max(y, PROF[1][0] + 0.02), skirt = ss(waist - 0.02, y0, y); const r = ringAt(yy, 1.05 + 0.06 * skirt, 1.07 + 0.06 * skirt, 0.016 + 0.008 * ss(yC, y0, y), torsoMod(yy, 0, gf)); r.c = [0, y, r.c[2]]; shoulderSeam(r, y); r.arc = [FRONT + openAt(y), FRONT - openAt(y) + PI * 2]; if (y < waist) { const lr = 0.078 * LG * (0.8 + 0.2 * W) * 1.1 + 0.028; r.ru = Math.max(r.ru, (hw + lr) * (1 + 0.06 * skirt)); r.rv = Math.max(r.rv, lr * 1.15 + 0.01); } return r; });
      rr.push({ ...ringAt(yN + 0.005, 1.06, 1.06, 0.024), c: [0, yN + 0.005, prof(yN)[3] - 0.012], arc: [FRONT + openAt(yN) + 0.1, FRONT - openAt(yN) - 0.1 + PI * 2] });
      if (!sp.lod) {
        // Continue both lapels around the nape. Turn the outer edge
        // inward to keep the white backing out of the opening.
        for (const y of [yN+.019,yN+.028]) {
          const r = ringAt(y,1.03,1.03,.016);
          const cut = openAt(y)+.16;
          rr.push({...r,arc:[FRONT+cut,FRONT+2*PI-cut]});
        }
      } else {
        // Use the same cut at the front and at the lapel edge so
        // the coarser chest rings don't leave an exposed stripe of skin.
        const collar = rr.at(-1);
        collar.arc = [FRONT+openAt(yN+.005), FRONT+2*PI-openAt(yN+.005)];
        // Cross over the sternum and carry the upper flap to the belt.
        for (const side of [-1,1]) {
          // Keep the jacket and trim on the same decimated rows.
          const stride = Math.round(1/sp.lod);
          const start = rr.findIndex((r,i) => i%stride===0 && r.c[1] >= (side>0 ? yC-.066 : waist-.048));
          const fold = rr.slice(start).map(r => {
            const y = r.c[1];
            const angle = FRONT + side*(openAt(y)+.065*ss(yC-.04,yC+.025,y)) + .97*ss(yC-.012,waist,y);
            return {...r, ru:r.ru+.009, rv:r.rv+(side>0 ? .015 : .021), arc:[angle-.108,angle+.108]};
          });
          m.loft('belt',fold,{n:6,weights:(k,p,a)=>torsoW(p,a),tile:.32});
        }
      }
      const bolt = sp.name === 'bolt';
      if (bolt) {
        // The obi compresses the cotton. Fan the folds out from each
        // hip, losing the ridge as the cloth stretches over the ribs.
        for (const r of rr) {
          const y = r.c[1]-waist, mod = r.mod;
          if (y < .025 || y > .25) continue;
          r.mod = a => {
            const d = wrapA(a-BACK), side = Math.abs(d);
            const rise = y - .038*side - .013*Math.sin(d*3);
            return (mod ? mod(a) : 1) + gauss(side-1,.92) *
              (.087*gauss(rise-.036,.021) + .055*gauss(rise-.108,.026)
              - .025*gauss(rise-.075,.014));
          };
        }
      }
      const segments = 40, stride = segments+1;
      const cloth = m.group('outer'), base = cloth.pos.length/3;
      m.loft('outer', rr, { n: segments, weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
      if (bolt) {
        const binding = (mat, rows, lift) => m.loft(mat, rows.map(r => ({
          ...r, ru:r.ru+lift, rv:r.rv+lift
        })), {n:40, weights:(k,p,a)=>torsoW(p,a), tile:.28});
        binding('belt', rr.slice(-4), .004);
        binding('band', rr.slice(-2), .006);

        // Sample the actual jacket triangles for the back embroidery.
        // Carry their skin weights through bends and shoulder rotation.
        const stitch = (u,v) => {
          const y = yC+.036+v*.102;
          const row = rr.findIndex(r=>r.c[1]>=y)-1;
          const t = (y-rr[row].c[1])/(rr[row+1].c[1]-rr[row].c[1]);
          const x = segments*(.5+u*.09), col = Math.floor(x), f = x-col;
          const i = base + row*stride+col;
          const tri = f>t ? [[i,1-f],[i+1,f-t],[i+stride+1,t]] : [[i,1-t],[i+stride+1,f],[i+stride,t-f]];
          const sample = data => [0,1,2].map(k=>tri.reduce((sum,[j,b])=>sum+b*data[j*3+k],0));
          const n = norm(sample(cloth.nrm));
          const w = tri.flatMap(([j,b])=>[0,1,2,3].map(k=>[cloth.joints[j*4+k],b*cloth.weights[j*4+k]]));
          return {p:add(sample(cloth.pos),mul(n,.003)), n, w, uv:[u*.38,v*.38]};
        };
        const stripe = (mat, pairs) => {
          const verts = pairs.flat().map(([x,y])=>stitch(x,y)), tris = [];
          for (let i=0;i<verts.length-2;i+=2) {
            for (const [a,b,c] of [[i,i+1,i+2],[i+1,i+3,i+2]]) {
              const normal = cross(sub(verts[b].p,verts[a].p),sub(verts[c].p,verts[a].p));
              tris.push(dot(normal,verts[a].n)>0 ? [a,b,c] : [a,c,b]);
            }
          }
          m.raw(mat,verts,tris);
        };
        for (const sign of [-1,1]) {
          stripe('belt',ys(-1.27,1.27,.12).map(a=>[.80,1].map(r=>[sign*r*Math.cos(a),r*Math.sin(a)])));
        }
        // A lightning stroke cuts across the breaks in the two arcs.
        const stroke = (a,b,c,d) => stripe('band',ys(0,1,.1).map(t=>[
          [lerp(a[0],c[0],t),lerp(a[1],c[1],t)], [lerp(b[0],d[0],t),lerp(b[1],d[1],t)]
        ]));
        stroke([.06,1.14],[.24,1.14],[-.53,-.15],[-.08,.09]);
        stroke([-.53,-.15],[-.08,.09],[.08,-.09],[.53,.15]);
        stroke([.08,-.09],[.53,.15],[-.24,-1.14],[-.06,-1.14]);
      }
      if (!sp.lod) for (const side of [1, -1]) { // the lapels: a strip on each edge of the opening, standing a little proud
        const lr = rr.map((r) => ({ ...r, ru: r.ru + 0.006, rv: r.rv + 0.006, arc: side > 0 ? [r.arc[0] - 0.02, r.arc[0] + 0.24] : [r.arc[1] - 0.24, r.arc[1] + 0.02] })).filter((r) => r.c[1] > waist - 0.03);
        if (sp.name === 'bolt') {
          const edge = lr.map(r=>({...r,ru:r.ru+.004,rv:r.rv+.004,
            arc:side>0?[r.arc[0],r.arc[0]+.072]:[r.arc[1]-.072,r.arc[1]]}));
          m.loft('band', edge, { n:3, weights:(k,p,a)=>torsoW(p,a),tile:.28 });
        }
        m.loft(sp.name === 'bolt' ? 'belt' : 'outer', lr, { n: 5, weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
      }
    } else {
    const rings = ys(y0, y1, contour ? .012 : .025).map((y) => shoulderSeam(ringAt(y, 1.08, 1.11, 0.02 + 0.01 * ss(yC, y0, y), torsoMod(y, 0, of)), y));
    rings.push({ ...ringAt(yN + 0.01, 1.02, 1.02, 0.02), c: [0, yN + 0.01, prof(yN)[3] - 0.01] });
    rings.push({ ...ringAt(yN + 0.055, 1.25, 1.25, 0.03), c: [0, yN + 0.055, prof(yN)[3] - 0.015] }); // the collar stands and rolls out
    if (kind === 'track') {
      // A short ribbed stand collar with a turned edge and a navy lining.
      const lip = rings.pop();
      for (const [dy,dr] of [[-.029,-.006],[-.017,-.006],[-.009,-.004],[-.004,-.004],[0,-.006]]) {
        rings.push({...lip,c:add(lip.c,[0,dy,0]),ru:lip.ru+dr,rv:lip.rv+dr});
      }
      const edge = rings.at(-1);
      const roll = (dy,dr)=>({...edge,c:add(edge.c,[0,dy,0]),ru:edge.ru+dr,rv:edge.rv+dr});
      const arc = [FRONT+open, FRONT+2*PI-open];
      m.loft('pants',[roll(-.007,.001),roll(-.002,.002),roll(.002,0),roll(.002,-.006),
        roll(-.003,-.01),roll(-.044,-.015)],{n:36,arc,weights:(k,p,a)=>torsoW(p,a),tile:.32});
      m.loft('wrap',[roll(-.015,.002),roll(-.011,.002)],{n:36,arc,weights:(k,p,a)=>torsoW(p,a),tile:.32});
    }
    const coat=m.group('outer'), coatBase=coat.pos.length/3, coatSegments=36;
    m.loft('outer', rings, { n: coatSegments, arc: [FRONT + open, FRONT - open + PI * 2], weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
    if (kind === 'track') {
      // Cut the chevrons from the jacket profile. Each stripe follows the
      // rib cage front and back, dipping at the zipper and spine.
      const weights = (k,p,a)=>torsoW(p,a);
      const arc = [FRONT+open, FRONT+2*PI-open];
      // Neighbouring panels meet on identical rings. Layered ribbons
      // intersected at the folds when the upper arm came forward.
      for (const [mat,offsets] of [['pants',[-.054,-.049]],['hat',[-.049,-.036,-.023,-.010,.003]],
        ['pants',[.003,.014]],['wrap',[.014,.026,.039]]]) {
        const stripe = offsets.map(offset=>({
          c:[0,yC+offset,0],ru:.21,rv:.17,
          surface:a=>{
            const y = yC+offset+.094*Math.abs(Math.cos(a));
            const r=shoulderSeam(ringAt(y,1.08,1.11,.02+.01*ss(yC,y0,y),torsoMod(y,0,of)),y);
            const scale=v=>Math.sign(v)*Math.pow(Math.abs(v),2/r.e)*r.mod(a);
            const lift = .009;
            return [(r.ru+lift)*scale(Math.cos(a)),y,r.c[2]+(r.rv+lift)*scale(Math.sin(a))];
          }
        }));
        m.loft(mat,stripe,{arc,n:54,weights,tile:.32});
      }
      const raised = (r,h)=>{
        h -= .008*ss(ySh,yN,r.c[1]);
        return {...r,ru:r.ru+h,rv:r.rv+h};
      };
      for (const a of arc) {
        m.loft('pants',rings.map(r=>raised(r,.012)),{n:4,arc:[a-.067,a+.067],weights,tile:.3});
        m.loft('wrap',rings.map(r=>raised(r,.014)),{n:3,arc:[a-.018,a+.018],weights,tile:.3});
      }
      m.loft('pants',rings.slice(0,5).map(r=>raised(r,.005)),{n:36,arc,weights,tile:.32});
      m.loft('band',rings.slice(1,3).map(r=>raised(r,.009)),{n:36,arc,weights,tile:.32});
      // Gold curb chain over the ribbed shirt.
      const link = t=>{
        const y = yN-.151+.119*Math.abs(t)**1.54;
        const r = ringAt(y,1.05,1.06,.013,torsoMod(y,0,shirtFolds));
        const a = FRONT+.56*t;
        return [r.ru*Math.cos(a),y,r.c[2]+(r.rv+.011)*r.mod(a)*Math.pow(Math.sin(a),2/r.e)];
      };
      // Space the interlocking links by distance along the drape. A
      // uniform step in t crowds them together just above the pendant.
      const path = [link(-1)], dist = [0];
      for (let i=1;i<=100;i++) {
        path.push(link(i/50-1));
        dist.push(dist[i-1]+Math.hypot(...sub(path[i],path[i-1])));
      }
      const count = 30, pitch = dist.at(-1)/count;
      const sample = d=>{
        const i = Math.min(99,dist.findLastIndex(x=>x<=d));
        return add(path[i],mul(sub(path[i+1],path[i]),(d-dist[i])/(dist[i+1]-dist[i])));
      };
      for (let i=0;i<count;i++) {
        const d = i*pitch, centre = sample(d+pitch/2);
        const axis = norm(sub(sample(d+pitch),sample(d)));
        const side = norm(cross(Z,axis)), tilt = i%2 ? -.69 : .69;
        const across = add(mul(side,Math.cos(tilt)),mul(cross(axis,side),Math.sin(tilt)));
        const V = cross(axis,across);
        const loop = Array.from({length:11},(_,j)=>{
          const a = PI*j/5;
          const U = norm(add(mul(axis,Math.cos(a)),mul(across,1.65*Math.sin(a))));
          const c = add(centre,add(mul(axis,.76*pitch*Math.cos(a)),mul(across,.46*pitch*Math.sin(a))));
          return {c,U,V,ru:.00225,rv:.0026};
        });
        m.loft('metal',loop,{n:5,bone:BI.Chest});
      }
      // Recessed vinyl disc with a raised label and a bevelled gold bezel.
      const centre = add(link(0),[0,-.029,.004]);
      const disc = (mat,sections)=>m.loft(mat,sections.map(([r,z])=>({
        c:add(centre,[0,0,z]),U:X,V:Y,ru:r,rv:r
      })),{n:24,bone:BI.Chest});
      m.ellipsoid('metal',add(link(0),[0,-.003,.002]),.005,.008,.005,{bone:BI.Chest,steps:5,n:10});
      disc('metal',[[.001,-.005],[.025,-.005],[.028,-.002],[.028,.003],[.026,.006],[.023,.006],[.022,.004]]);
      disc('pants',[[.023,.004],[.019,.004],[.018,.005],[.017,.004],[.009,.004]]);
      disc('metal',[[.01,.004],[.009,.006],[.002,.006],[.001,.002]]);
    }
    if (kind === 'longcoat') {
      // Brass buttons follow the lapel vertices through torso bends.
      for (const side of [1,-1]) {
        const a = side>0 ? FRONT+open : FRONT-open;
        for (const offset of [-.17,-.105,-.04,.025]) {
          const row=rings.findIndex(r=>r.c[1]>=yC+offset);
          const i=coatBase+row*(coatSegments+1)+(side>0 ? 1 : coatSegments-1);
          const centre=coat.pos.slice(3*i,3*i+3);
          const w=Array.from({length:4},(_,j)=>[coat.joints[4*i+j],coat.weights[4*i+j]]);
          m.ellipsoid('metal',centre,.011,.011,.009,{n:10,steps:6,weights:()=>w});
        }
        const piping = rings.map(r=>({...r,ru:r.ru+.005,rv:r.rv+.005}));
        m.loft('band',piping,{n:3,arc:[a-.049,a+.049],weights:(k,p,a)=>torsoW(p,a),tile:.2});
      }
    }
    if (kind === 'crop') for (const sd of [1, -1]) m.loft('trim', ys(y0 - 0.005, ySh - 0.02, 0.03).map((y) => ringAt(y, 1.1, 1.13, 0.027 + 0.01 * ss(yC, y0, y), torsoMod(y, 0, of))), { n: 2, arc: sd > 0 ? [FRONT + open, FRONT + open + 0.07] : [FRONT - open - 0.07 + PI * 2, FRONT - open + PI * 2], weights: (k, P, a) => torsoW(P, a), tile: 0.3 }); // glowing piping on the edges
    }
    if (kind === 'hivis') for (const y of [yS + 0.06, yC + 0.06]) m.loft('reflect', [ringAt(y - 0.018, 1.1, 1.13, 0.028), ringAt(y + 0.018, 1.1, 1.13, 0.028)].map((r) => ({ ...r, mod: torsoMod(r.c[1]) })), { n: 36, arc: [FRONT + open, FRONT - open + PI * 2], weights: (k, P, a) => torsoW(P, a), tile: 0.3 });
    if (kind === 'longcoat' || kind === 'tailcoat') { // skirts below the waist (tails are split at the back)
      const yb = kind === 'tailcoat' ? yKn + 0.02 : yKn - 0.1;
      const rr = ys(yb, waist - 0.01, 0.03).reverse().map((y) => { const t = ss(waist, yb, y); const r = ringAt(Math.max(y, PROF[1][0]), 1.12 + 0.18 * t, 1.18 + 0.2 * t, 0.03 + 0.035 * t, torsoMod(Math.max(y, PROF[1][0]), 0, [[y, 0, 1, null]])); r.c = [0, y, r.c[2] - 0.01 * t]; r.ru = Math.max(r.ru, prof(yHip)[1] * bw * 1.12 + 0.03 + 0.06 * t); r.rv = Math.max(r.rv, prof(yHip)[2] * bd * 1.15 + 0.03 + 0.05 * t); r.mod = (a) => 1 + 0.03 * Math.sin(a * 7 + y * 9) * t; return r; });
      if (kind === 'tailcoat') { m.loft('outer', rr, { n: 12, arc: [BACK + 0.06, BACK + 1.6], weights: (k, P) => tailW(P), tile: 0.5 }); m.loft('outer', rr, { n: 12, arc: [BACK - 1.6, BACK - 0.06], weights: (k, P) => tailW(P), tile: 0.5 }); }
      else if (sp.lod) { m.loft('outer', rr, { n: 18, arc: [FRONT + open + 0.15, FRONT + PI - 0.03], weights: (k, P) => tailW(P), tile: 0.5 }); m.loft('outer', rr, { n: 18, arc: [FRONT + PI + 0.03, FRONT + 2 * PI - open - 0.15], weights: (k, P) => tailW(P), tile: 0.5 }); }
      else { // the skirt on its chains: roots 6 cm above the hip joints and 3 cm out from the cloth (clear of the thighs' reach), joints down the cloth to the hem
        // Cut the riding coat back to the hip seams so a lifted thigh clears the braid.
        const aS = PI + .09, aE = 2 * PI - .09, NC = SKIRT_CHAINS, NB = SKIRT_BONES;
        const yR = Math.min(waist - 0.02, yHip + 0.06), ringOf = (y) => rr.reduce((b, r) => (Math.abs(r.c[1] - y) < Math.abs(b.c[1] - y) ? r : b));
        const on = (r, a, out) => { const e = r.e ?? 2, mm = r.mod ? r.mod(a) : 1, sx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 2 / e), sz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 2 / e);
          return [r.c[0] + (r.ru * mm + out) * sx, r.c[1], r.c[2] + (r.rv * mm + out) * sz]; };
        const at = {};
        for (let i = 0; i < NC; i++) {
          const a = aS + ((aE - aS) * i) / (NC - 1);
          for (let j = 0; j <= NB; j++) {
            const y = yR + ((yb - yR) * j) / NB, p = on(ringOf(y), a, j ? 0.005 : 0.03);
            at['Skirt' + i + (j < NB ? '_' + j : '_end')] = [p[0], y, p[2]];
          }
        }
        SKIRT_AT.set(sp.name, at);
        const skirtW = (P, a) => { // across between the two nearest chains by angle, down along the bone the vertex lies on
          // The braid extends past each open edge. Clamp it to the adjacent chain.
          const s = Math.min(NC - 1, Math.max(0, (a - aS) / (aE - aS) * (NC - 1)));
          const i = Math.min(NC - 2, Math.floor(s)), u = s - i;
          const v = Math.min(NB - 1e-4, ((yR - P[1]) / (yR - yb)) * NB);
          let down; // [bone index (-1: the hips), weight]
          if (v <= 0) { const h = ss(0, -0.5, v * 3); down = [[-1, 0.5 + 0.5 * h], [0, 0.5 - 0.5 * h]]; }
          else { const j = Math.floor(v), f = v - j; down = f >= 0.5 ? [[j, 1]] : [[j - 1, 0.5 - f], [j, 0.5 + f]]; }
          const w = [];
          for (const [c, k] of [[i, 1 - u], [i + 1, u]]) for (const [j, d] of down) if (k * d > 0) w.push([j < 0 ? BI.Hips : BI['Skirt' + c + '_' + j], k * d]);
          return w;
        };
        // The braid follows the same spring chains as the hem.
        for (const a of [aS,aE]) {
          const edge = rr.map(r=>({...r,ru:r.ru+.004,rv:r.rv+.004}));
          m.loft('band',edge,{n:3,arc:[a-.038,a+.038],weights:(k,p,a)=>skirtW(p,a),tile:.2});
        }
        const hem = rr.slice(-2).map(r=>({...r,ru:r.ru+.005,rv:r.rv+.005}));
        m.loft('band',hem,{n:36,arc:[aS,aE],weights:(k,p,a)=>skirtW(p,a),tile:.2});
        m.loft('outer', rr, { n: 18, arc: [aS, FRONT + PI - 0.03], weights: (k, P, a) => skirtW(P, a), tile: 0.5 });
        m.loft('outer', rr, { n: 18, arc: [FRONT + PI + 0.03, aE], weights: (k, P, a) => skirtW(P, a), tile: 0.5 });
      }
    }
  }
  if (sp.armor) { // a chest plate and a back plate
    const rr = ys(yS + 0.02, ySh - 0.02).map((y) => ringAt(y, 1.15, 1.2, 0.03, torsoMod(y)));
    m.loft('metal', rr, { n: 20, arc: [FRONT - 1.25, FRONT + 1.25], weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
    m.loft('metal', rr, { n: 20, arc: [BACK - 1.1, BACK + 1.1], weights: (k, P, a) => torsoW(P, a), tile: 0.5 });
  }
  if (sp.hood) { // a hood lying on the upper back
    const hc = [0, yN - 0.03, -prof(yN)[2] * bd - 0.04];
    m.ellipsoid('shirt', hc, 0.15 * bw, 0.07, 0.075, { weights: (k, P, a) => torsoW(P, a), steps: 7, n: 16, mod: (a) => 1 + 0.06 * Math.sin(a * 5) });
    for (const sx of [0.045, -0.045]) m.capsule('band', [sx, yN - 0.02, prof(yN)[2] * bd + 0.03], [sx, yC - 0.06, prof(yC)[2] * bd + 0.045], 0.006, 0.006, { weights: (t, P, a) => torsoW(P, a), n: 6, caps: 2 });
  }

  // ── neck ──
  if (!bareNeck) m.loft('skin', ys(yN - 0.02, yNT, contour ? .007 : .015).map((y) => ({ c: [0, y, neckR(y)[2]], U: X, V: Z, ru: neckR(y)[0], rv: neckR(y)[1], e: 2.2, mod: (a) => 1 + 0.06 * gauss(wrapA(a - FRONT), 0.4) * gauss(y - (yN + 0.06), 0.03) })), { n: 18, uvFn:torsoUV, weights: (k, P) => (P[1] < yN + 0.02 ? torsoW(P, 0) : headW(P)), tile: 0.3 });

  // ── head: a modelled face (facemesh.mjs): sockets, eyeballs, lids, brows, nose, lips, teeth, ears; the jaw, lids and brows move ──
  const bodyUVEnd = m.group('skin').uv.length;
  const head = buildHead({ m, BI, world, sp });
  const { hc, R, RZ, HY } = head.layout, jawW = head.layout.jawW;
  const headRing = (t, k = 1, add = 0) => { const r = head.ring(t, k, add); const mod0 = r.mod; r.mod = (a) => 1 + (mod0(a) - 1) * 0.35; return r; }; // hair and hats follow the skull, not the face detail

  if (sp.moustache) for (const sd of [1, -1]) m.capsule('hair', [sd * 0.008, hc[1] - 0.058 * HS, hc[2] + RZ * 0.98], [sd * 0.06 * HS, hc[1] - 0.07 * HS, hc[2] + RZ * 0.8], 0.012 * HS, 0.005 * HS, { bone: BI.Head, n: 8, caps: 2 });
  if (sp.name === 'crowd8') {
    // The teacher's beard narrows below the jaw. Sweep the sideburns
    // up to the temples and leave the upper lip clear in the centre.
    const chin = head.layout.toWorld;
    const beard = [];
    for (let i=0; i<=12; i++) {
      const t = i/12;
      beard.push({c:chin([0,-.183+.101*t,.074]), ru:.074, rv:.09, surface:a=>{
        const side = Math.abs(a-FRONT)/1.52;
        const u = Math.cos(a);
        return chin([u*(.012+.062*t**.65),
          -.18+.097*t+.054*side*side+.046*t*side**3+.003*Math.sin(17*a+t),
          .068+.033*t-.088*side**1.75+.004*Math.cos(13*a)]);
      }});
    }
    m.loft('hair',beard,{n:42,arc:[FRONT-1.52,FRONT+1.52],bone:BI.Head,tile:.17});
    for (const side of [-1,1]) {
      m.capsule('hair',chin([side*.003,-.060,.098]),chin([side*.047,-.093,.077]),
        .010,.004,{bone:BI.Head,n:12,caps:3});
    }
  } else if (sp.beard) { const r = []; for (let i = 0; i <= 6; i++) { const t = -1.06 + 0.5 * (i / 6); const hr = headRing(t, 1.07, 0.006); hr.mod = (a) => 1 + 0.05 * noise1(a * 6 + i, 3); r.push(hr); } m.loft('hair', r, { n: 24, arc: [FRONT - 1.7, FRONT + 1.7], bone: BI.Head, tile: 0.2 }); }

  if (sp.mask) { const r = []; for (let i = 0; i <= 6; i++) { const t = -1.05 + 0.95 * (i / 6); r.push(headRing(t, 1.06, 0.004)); } r.forEach((x, i) => { x.mod = (a) => 1 + 0.02 * Math.sin(a * 9 + i); }); m.loft('mask', r, { n: 28, bone: BI.Head, tile: 0.2 }); }

  // hair and hats
  const hairW = (P) => { // the hair root moves with the head; long hair hands over to the spring bones below it
    const ya = B('HairA')[1], yb = B('HairB')[1];
    if (P[1] > ya) return [[BI.Head, 1]];
    const t = ss(ya, yb, P[1]);
    return [[BI.Head, (1 - t) * ss(ya - 0.12, ya, P[1])], [BI.HairA, (1 - t) * (1 - ss(ya - 0.12, ya, P[1])) + 0.001], [BI.HairB, t]];
  };
  const shell = (t0, t1, k, add, steps, o = {}) => { const r = []; for (let i = 0; i <= steps; i++) { const t = t0 + (t1 - t0) * (i / steps); const hr = headRing(Math.min(t, 0.999), k, add); if (o.mod) hr.mod = o.mod(t, i); r.push(hr); } return r; };
  const tuft = (seed, amp) => (t, i) => (a) => 1 + amp * (noise1(a * 7 + seed, seed) - 0.5) * ss(-0.6, 0.6, t);
  const hairCut = sp.hair ?? 'crop';
  const scalp = (k = 1.06, add = 0.006, seed = 1) => {
    m.loft('hair', [...shell(0.28, 1.0, k, add, 9, { mod: tuft(seed, 0.1) })], { n: 28, bone: BI.Head, tile: 0.25 }); // crown down to the hairline
    m.loft('hair', shell(-0.4, 0.3, k, add, 6, { mod: tuft(seed + 3, 0.08) }), { n: 18, arc: [BACK - 1.8, BACK + 1.8], bone: BI.Head, tile: 0.25 }); // the sides and back
  };
  // swept clumps over the scalp break up the outline (a smooth shell reads as a helmet)
  const clumps = (rows, len, rad, sweep, seed) => {
    for (let r = 0; r < rows; r++) for (let i = 0, nI = 5 + r * 2; i < nI; i++) {
      const ph = 0.12 + (r / rows) * 1.35, th = -PI * 0.9 + 1.8 * PI * ((i + 0.5) / nI) + (noise1(i * 3 + r * 17, seed) - 0.5) * 0.3;
      const nrm = norm([Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)]);
      if (nrm[2] > 0.55 && nrm[1] < 0.75) continue; // keep the forehead clear
      const base = add(hc, [nrm[0] * R * 1.02, nrm[1] * HY * 1.02, nrm[2] * RZ * 1.02]);
      const tdir = norm(add(mul(nrm, 0.2), [nrm[0] * 0.3, -0.25 - 0.5 * sweep, -0.85 * sweep - 0.2]));
      const side = norm([tdir[1] * nrm[2] - tdir[2] * nrm[1], tdir[2] * nrm[0] - tdir[0] * nrm[2], tdir[0] * nrm[1] - tdir[1] * nrm[0]]);
      m.cone('hair', base, add(base, mul(tdir, len * (0.75 + 0.5 * noise1(i + r * 7, seed + 1)))), rad, { ratio: 0.42, U: side, V: nrm, bone: BI.Head, n: 7, rings: 4, bend: mul(nrm, -0.02) });
    }
  };
  // ── hair cards (full detail fighters): ribbons of the alpha-tested strand texture along curves that grow from the
  // scalp, lit with the outward normal of the hair volume (so the cards shade like a mass of hair, not flat planes);
  // crossed pairs for standing tufts. The anisotropic highlight runs along each card's v (KHR_materials_anisotropy).
  const cardStyle = !sp.lod && (hairCut === 'spiky' || hairCut === 'mohawk' || hairCut === 'ponytail');
  let rs = sp.name.length * 977 + 13;
  const rnd = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  const hcC = [0, hc[1] - 0.02 * HS, hc[2]];
  /** a point on the scalp at ring height t and loft angle a (PI/2 the front), and its outward direction */
  const scalpPt = (t, a, out = 0) => { const r = headRing(t); const cs = Math.cos(a), sn = Math.sin(a); const p = [r.ru * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / r.e), r.c[1], r.c[2] + r.rv * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / r.e)]; const n = norm(sub(p, hcC)); return [add(p, mul(n, out)), n]; };
  // the cards' facing: per triangle, the sign of (face normal . its vertices' normal), summed over every card (checked below)
  const facing = { out: 0, in: 0 };
  /** one card along pts: width w0 at the root to w1 at the tip; twist: 0 flat to the scalp, PI/2 standing; u0 the texture strip */
  const card = (pts, w0, w1, twist, weights, u0 = rnd() * 0.6, uw = 0.4) => {
    const verts = [], tris = [], K = pts.length;
    for (let i = 0; i < K; i++) {
      const s = i / (K - 1), tg = norm(sub(pts[Math.min(K - 1, i + 1)], pts[Math.max(0, i - 1)])), out = norm(sub(pts[i], hcC));
      const side0 = norm(cross(tg, out)), up0 = norm(cross(side0, tg));
      const side = add(mul(side0, Math.cos(twist)), mul(up0, Math.sin(twist))), w = lerp(w0, w1, Math.pow(s, 0.8)) * 0.5;
      const n = norm(add(out, mul(tg, -0.15)));
      const tn = norm(sub(side, mul(n, dot(side, n)))); // the tangent (u across the card) for the anisotropic highlight: no derivative frame
      for (const k of [-1, 1]) verts.push({ p: add(pts[i], mul(side, k * w)), n, t: [...tn, 1], uv: [u0 + (k > 0 ? uw : 0), s], w: weights(s, pts[i]), tag: 'hair' });
      if (i) { const a = (i - 1) * 2, b = i * 2; tris.push([a, b + 1, b], [a, a + 1, b + 1]); }
    }
    // wound so the front face looks the way the normals point (out of the hair mass). A card wound the other way is a back
    // face from outside: double-sided shading turns its normal inward and the rim light lit the hair pale lilac. Which
    // winding that is depends on the card's twist (a lying card and a standing one face different ways), so it is chosen
    // per card from the sum over its triangles. FIGHTER_CARD_WINDING=inward keeps the opposite choice: the facing check
    // below must stop it (its control).
    const facingOf = (t) => t.reduce((q, [a, b, c]) => q + dot(cross(sub(verts[b].p, verts[a].p), sub(verts[c].p, verts[a].p)), add(add(verts[a].n, verts[b].n), verts[c].n)), 0);
    if ((facingOf(tris) < 0) !== CARD_INWARD) for (const t of tris) [t[1], t[2]] = [t[2], t[1]];
    for (const [a, b, c] of tris) {
      const d = dot(cross(sub(verts[b].p, verts[a].p), sub(verts[c].p, verts[a].p)), add(add(verts[a].n, verts[b].n), verts[c].n));
      if (d > 0) facing.out++; else if (d < 0) facing.in++;
    }
    m.raw('hairCard', verts, tris);
  };
  const onHead = () => [[BI.Head, 1]];
  // Solid curved locks carry the hair's silhouette under rim lighting.
  // Each strand tapers from a broad root to a hooked, offset point.
  const lock = (root, arch, tip, radius, aspect = .62, weights = onHead) => {
    const rings = [0,.13,.27,.41,.55,.68,.80,.91,1].map((t, i) => {
      const c = add(add(mul(root,(1-t)**2),mul(arch,2*t*(1-t))),mul(tip,t*t));
      const dir = norm(add(mul(sub(arch,root),1-t),mul(sub(tip,arch),t)));
      const V = norm(cross(dir, X)), U = norm(cross(V, dir));
      const ru = radius * [.75,.9,1,.96,.86,.7,.48,.26,.04][i];
      return {c,U,V,ru,rv:ru*aspect};
    });
    // Bolt's short locks also have strand cards. Omit the two
    // intermediate rings on the widest section and near the point.
    if (sp.name === 'bolt') {
      rings.splice(6,1);
      rings.splice(2,1);
    }
    m.loft('hair', rings, { weights, n: 7, tile: .18 });
  };
  if (sp.name === 'bolt') {
    // Sweep across the part, then back along the skull. Each row
    // overlaps the previous tips in profile. Offset the thin ends from
    // their solid core so the strand texture follows the same curve.
    const point = (x,y,z) => add(hc,[x*R,y*HY,z*RZ]);
    const tuft = (root,bend,tip,radius) => {
      lock(root,bend,tip,radius,.79);
      for (const side of [-1,1]) for (const layer of [-1,1]) {
        const end = add(tip,[side*(.003+.006*rnd()),.006*rnd(),layer*.007]);
        const arch = add(bend,[side*radius*.69,layer*.009,layer*radius*.86]);
        const path = Array.from({length:6},(_,j)=>{
          const t=j/5;
          return add(add(mul(root,(1-t)**2),mul(arch,2*t*(1-t))),mul(end,t*t));
        });
        card(path,radius*1.27,.0018,(rnd()-.5)*1.7,onHead);
      }
    };
    for (let i=-3; i<=3; i++) {
      const x = i*.27, edge = x*x;
      const h = 1.51-.7*edge+.13*Math.sin(i*2.4+.7);
      tuft(point(x,.56,.59-.4*edge),point(x+.11,1.22-.36*edge,1.04-.48*edge),
           point(x*.98+.48-.27*edge,h,.11+.31*Math.sin(i*3.8)),.023);
      tuft(point(x,.69-.26*edge,.04),point(x*1.31,1.43-.68*edge,.09),
           point(x*1.2+.14,h-.08,-.65+.15*Math.cos(i*2)),.023);
      tuft(point(x,.46,-.51+.29*edge),point(x*1.27,1.06-.39*edge,-.81),
           point(x*1.13-.06,1-.26*edge+.15*Math.sin(i*4),-1.27+.35*edge),.021);
    }
    for (const side of [-1,1]) {
      tuft(point(side*.79,.54,.3),point(side*1.26,.83,.19),point(side*1.1,.72,-.75),.018);
      tuft(point(side*.69,.62,-.31),point(side*1.17,1.04,-.57),point(side*.88,.77,-1.06),.025);
    }
    // A loose forelock crosses the band beside the outside eyebrow.
    lock(point(-.23,.75,.58),point(-.92,1.01,1.09),point(-.75,.32,.89),.016,.59);
    lock(point(-.42,.73,.52),point(-1.01,.88,.84),point(-.92,.46,.77),.011,.55);
    const tie = point(0,.4,-1.07);
    m.ellipsoid('band',tie,.026,.023,.027,{bone:BI.Head,n:12,steps:7,e:2.4});
    for (const s of [-1,1]) {
      lock(add(hc,[s*R*.88,HY*.4,.036]),add(hc,[s*R*1.08,.018,.052]),
           add(hc,[s*R*.93,-HY*.22,.048]),.008,.72);
      m.loft('band', ys(0,1,.1).map(t=>({
        c:add(tie,[s*t*.068,-t*(s>0?.155:.089)+.025*Math.sin(5*t),-t*(s>0?.198:.27)]),
        U:Y,V:X,ru:.018-.007*t,rv:.003
      })),{n:6,weights:k=>[[BI.Head,1-k/10],[BI.HairA,k/10]],tile:.2});
    }
  }
  if (sp.name === 'mara') {
    // Part the front above the right brow. Taper solid curved locks
    // into thin, offset strands that pick up the light as she turns.
    const point = ([x,y,z]) => add(hc,[x*R,y*HY,z*RZ]);
    const sweep = (a,b,c,d,radius) => {
      const [root,first,second,end] = [a,b,c,d].map(point);
      const path = Array.from({length:11},(_,i)=>{
        const t=i/10, u=1-t;
        return add(add(mul(root,u**3),mul(first,3*u*u*t)),
                   add(mul(second,3*t*t*u),mul(end,t**3)));
      });
      const rings = path.map((centre,i)=>{
        const dir=norm(sub(path[Math.min(i+1,10)],path[Math.max(0,i-1)]));
        const U=norm(cross(dir,sub(centre,hcC))), V=norm(cross(dir,U));
        const ru=radius*(.65+.35*ss(0,3,i))*(1-.98*ss(3,10,i));
        return {c:centre,U,V,ru,rv:.63*ru};
      });
      m.loft('hair',rings,{bone:BI.Head,n:7,tile:.16});
      for (const side of [-1,0,1]) {
        const strand=rings.map(({c,U,V,ru,rv},i)=>{
          const t=i/10;
          return add(add(c,mul(U,side*(.56*ru+.0025*t*t))),
                     mul(V,-rv*(side ? .85 : 1.07)-.0008*t));
        });
        card(strand,radius*(side ? .43 : .62),.0006,side*.29,onHead,.14+.17*(side+1),.32);
      }
    };
    for (let i=0;i<4;i++) {
      sweep([.26,.66,.57],[.77,.93+i*.025,.86-i*.1],
            [1.24,.41+i*.084,.65-i*.15],[.92,.12+i*.07,-.11-i*.08],.017);
    }
    for (let i=0;i<6;i++) {
      sweep([.29,.69,.58],[.12,.48+i*.124,1.23-i*.085],
            [-1.19,.42+i*.078,1.03-i*.056],[-.99,.08+i*.055,.28-i*.138],.018);
    }
    // One loose forelock falls past the cheek. The opposite temple
    // tucks behind the ear so the profile reads from either seat.
    sweep([-.45,.61,.73],[-1.28,.41,1.05],[-.77,-.19,.72],[-1.06,-.49,.66],.011);
    sweep([-.65,.52,.54],[-1.31,.43,.62],[-1.17,-.18,.46],[-.97,-.36,.59],.008);
    sweep([.53,.62,.66],[1.13,.42,.69],[1.09,.03,.43],[1.01,-.2,.39],.011);
    for (const side of [-1,1])
      sweep([side*.68,.57,.51],[side*1.22,.42,.44],[side*1.09,.11,.15],[side*.88,.07,-.47],.018);
  }
  if (sp.shades) {
    // Dual inset lenses follow the brow and wrap around the temples.
    const glass = headRing(.36,1.05,.006);
    // Continue the band behind the ear pieces. The rolled edges tuck
    // into the scalp so the band stays closed during a profile turn.
    m.loft('shades', [.24,.26,.30,.40,.44,.46].map((t,i)=>
      headRing(t,1.05,[-.008,.004,.006,.006,.004,-.008][i])),
      {bone:BI.Head,n:40,tile:.28});
    m.loft('trim',[headRing(.32,1.05,.007),headRing(.36,1.05,.007)],
      {arc:[BACK-1.62,BACK+1.62],bone:BI.Head,n:24,tile:.25});
    for (const s of [-1,1]) {
      const angle = s*.37, u=[Math.cos(angle),0,-Math.sin(angle)];
      const v=[Math.sin(angle),0,Math.cos(angle)];
      const frame = add(glass.c,[s*glass.ru*.44,0,glass.rv*.89]);
      const lens = (mat,offset,w,h,d) =>
        m.ellipsoid(mat,add(frame,mul(v,offset)),w,h,d,{U:u,V:v,n:14,steps:7,bone:BI.Head,e:2.7});
      lens('shades',.001,.044,.027,.012);
      lens('trim',.009,.039,.022,.009);
      lens('shades',.015,.034,.018,.008);
      m.capsule('glow',add(frame,add(mul(v,.023),[-.014,.005,0])),
                add(frame,add(mul(v,.023),[.014,.008,0])),.002,.002,{bone:BI.Head,caps:1,n:5});
    }
    for (const s of [-1,1]) {
      m.ellipsoid('shades',add(hc,[s*R,HY*.27,.012]),.014,.033,.031,{n:10,steps:5,bone:BI.Head});
      const hub = (material,x,r) => m.ellipsoid(material,add(hc,[s*(R+x),HY*.27,.012]),
        .005,r,r,{n:14,steps:6,bone:BI.Head});
      hub('metal',.011,.025);
      hub('trim',.013,.020);
      hub('shades',.015,.016);
      hub('glow',.017,.009);
    }
  }
  if (sp.goatee) {
    // Wrap the chin in a single tapered mass. The contour dips below the
    // lip and rises toward the ear, fading into the stubble at each end.
    const beard = (t,phi) => {
      const side = Math.abs(phi);
      const top = -.084+.039*ss(.30,1.36,side)+.0012*Math.sin(43*phi);
      const y = lerp(-.126+.033*ss(.15,1.48,side),top,t);
      const {point,jaw} = head.jawSurface(y,phi);
      const fade = ss(1.49,.71,side);
      const fibers = .0008*Math.cos(49*phi+t)+.0005*Math.cos(76*phi-2*t);
      const depth = (.005+.005*(1-t)+fibers)*fade*ss(1,.60,t)-.0015;
      const drop = .007*fade*(1-t)**2;
      return {p:add(point,[depth*Math.sin(phi),-drop,depth*Math.cos(phi)]),jaw};
    };
    const rings = Array.from({length:17},(_,i)=>({
      c:head.layout.toWorld([0,-.126+.04*i/16,.04]),ru:.065,rv:.06,
      surface:a=>beard(i/16,FRONT-a).p
    }));
    m.loft('hair',rings,{n:80,arc:[FRONT-1.5,FRONT+1.5],tile:.14,
      weights:(k,p,a)=>{
        const w=beard(k/16,FRONT-a).jaw;
        return [[BI.Jaw,w],[BI.Head,1-w]];
      }});
    // A few tapered curls turn under the point of the chin.
    for (let i=-6;i<=6;i++) {
      const a=i*.112, root=beard(.56,a).p, tip=beard(.09,a).p;
      const arch=add(beard(.29,a).p,[.002*Math.sin(i),-.004,.006]);
      lock(root,arch,add(tip,[0,-.001+.001*Math.sin(5*i),-.003]),.004,.78,()=>[[BI.Jaw,1]]);
    }
  }
  // A continuous hairline from the temples around the ears to the nape.
  const hairline = a => {
    const side=Math.abs(wrapA(a-BACK));
    return -.59+.58*ss(.12,1.28,side)+.58*ss(1.21,1.94,side)+.023*Math.cos(11*a);
  };
  const crown = (y,a,out) => {
    const lift=ss(.56,1,y);
    const p=scalpPt(y,a,out*(1-.66*lift))[0];
    return add(p,[0,.012*lift,-.006*lift]);
  };
  if (cardStyle && hairCut === 'ponytail') {
    const rings=Array.from({length:18},(_,i)=>{
      const t=Math.sin(PI*.5*i/17);
      const ring=headRing(lerp(.02,.999,t));
      ring.surface=a=>{
        const y=lerp(hairline(a),.999,t);
        const lift=ss(0,.18,t)*(.008+.0014*Math.cos(14*a+y*3));
        return crown(y,a,lift-.0004);
      };
      return ring;
    });
    const tip=crown(.999,0,.008);
    rings.push({...rings.at(-1),surface:()=>[0,tip[1]+.0002,tip[2]]});
    m.loft('hair',rings,{n:56,bone:BI.Head,tile:.25});
  } else if (cardStyle) {
    const shellAt = (t0, t1, steps, arc) => {
      const rr = [];
      for (let i = 0; i <= steps; i++) {
        const t = lerp(t0,t1,i / steps), e = ss(0, 0.25, i / steps);
        // Lift the hair roots over the crown where radial expansion
        // alone leaves the skull poking through between rings.
        const rise = ss(.56,1,t);
        const r = headRing(Math.min(t,.999),1+.027*e,.0015+.003*e);
        r.c[1] += rise * .006;
        r.c[2] -= .006*rise;
        r.mod = a => 1 + .023*e*Math.sin(14*a + t*3);
        rr.push(r);
        if (arc) {
          const edge = lerp(1.2,1.79,ss(-.35,.39,t));
          rr.at(-1).arc = [BACK-edge,BACK+edge];
        }
      }
      if (!arc) {
        const last = rr.at(-1);
        rr.push({...last, c:add(last.c,[0,.0004,0]), ru:.0001, rv:.0001});
      }
      m.loft('hair', rr, { n: 48, bone: BI.Head, tile: 0.25, ...(arc ? { arc } : {}) });
    };
    if (hairCut === 'mohawk') { /* the shaved sides are painted (face texture) */ }
    else { shellAt(0.56, 1, 9); shellAt(-0.42, 0.58, 8, [BACK - 1.75, BACK + 1.75]); }
  }
  if (cardStyle && hairCut === 'mohawk') {
    // Sweep the crest from the forehead down to the nape. Each row
    // sets the root angle, lift, rake and lateral sweep in head space.
    const crest = [
      [.69,.139,.048,-.022], [.49,.171,.088,.019],
      [.27,.149,.119,-.009], [.04,.154,.153,.018],
      [-.21,.128,.161,.006], [-.48,.092,.151,-.012],
      [-.78,.073,.148,.014], [-1.04,.041,.113,-.008],
      [-1.30,.033,.091,.005], [-1.57,.013,.055,-.004],
    ];
    crest.forEach(([a,lift,rake,sweep],i) => {
      const size = HS * (sp.mohawk ?? 1), taper = 1 - .46 * ss(5,10,i);
      const base = add(hc,[0,Math.cos(a)*HY*.86,Math.sin(a)*RZ*.88]);
      const flex = .16 + .41*ss(1,8,i);
      // Keep the roots fixed to the skull. Give the longer tips the
      // same spring influence on solid locks and translucent strands.
      const skin = t => {
        const w = flex * ss(.16,1,t);
        return [[BI.Head,1-w],[BI.HairA,w]];
      };
      for (const side of [0,-1,1]) {
        const spread = side*taper;
        const root = add(base,[spread*.014,0,0]);
        const bend = add(root,mul([spread*.023-sweep*.3,lift*.96+.016*taper,
          .039*taper-rake*.45],size));
        const tip = add(root,mul([sweep+spread*.03,lift*(side ? .79+.1*rnd() : 1),
          -rake*(side ? .72+.2*rnd() : 1)],size));
        lock(root,bend,tip,(side ? .014 : .026)*taper*size,1.02,k=>skin(k/8));
        for (let j=0;j<3;j++) {
          const end = add(tip,mul([(rnd()-.5)*.015,.010*rnd(),-.012*rnd()],size*taper));
          const path = Array.from({length:7},(_,k)=>{
            const t=k/6;
            return add(add(mul(root,(1-t)**2),mul(bend,2*t*(1-t))),mul(end,t*t));
          });
          card(path,.023*size*taper,.003*size,(rnd()-.5)*2.4,skin);
        }
      }
    });
  }
  if (cardStyle && hairCut === 'ponytail') { // hair swept back over the scalp to a tie at the crown, the tail on its spring bones
    const tie = add(hc, [0, HY*.43, -RZ*.94]);
    // Follow the lifted shell from the forehead over the crown. Lower
    // the side sections and draw a second fan up from the nape.
    for (let j=-20;j<=20;j++) {
      const lane=(j+.22*rnd())/21;
      const pts=[];
      for (let k=0;k<=14;k++) {
        const t=k/14, u=PI*t, arch=Math.sin(u);
        const y=lerp(.57,.42,t)+arch*(.493-.45*lane*lane);
        const angle=Math.atan2(Math.cos(u),lane*(1.17+.58*arch)-.14*Math.sin(2*u));
        pts.push(crown(y,angle,.003+.007*arch+.0015*Math.sin(j)));
      }
      card(pts,.014,.006,.14*Math.sin(j),onHead);
    }
    for (let j=-19;j<=19;j++) {
      const lane=j/19, root=hairline(BACK+lane*1.49)-.05*rnd();
      const pts=[];
      for (let k=0;k<=8;k++) {
        const t=k/8;
        const y=lerp(root,.48,t);
        pts.push(scalpPt(y,BACK+lane*(1.49-1.28*t*t),.003+.007*Math.sin(t*PI))[0]);
      }
      card(pts,.002,.018,lane*.2,onHead);
    }
    // One curved spine carries both the solid ponytail and the fine
    // strands. Share the same spring weights at every cross section.
    const weights = t => {
      const a=ss(0,.42,t), b=ss(.40,.91,t);
      return [[BI.Head,1-a],[BI.HairA,a*(1-b)],[BI.HairB,a*b]];
    };
    const steps=16;
    const spine=Array.from({length:steps+1},(_,k)=>{
      const t=k/steps;
      const c=add(tie,mul([.007*Math.sin(2*PI*t),.024*Math.sin(PI*t)-.272*t**1.5,
        -.112*(1-Math.exp(-3.4*t))-.009*Math.sin(2*PI*t)],HS));
      const r=HS*(.016+.024*ss(.035,.34,t))*(1-.98*ss(.43,1,t));
      return {c,ru:r,rv:r*.79,U:X,mod:a=>1+.09*Math.sin(a*6+3*t)};
    });
    for (let k=0;k<=steps;k++) {
      const dir=sub(spine[Math.min(k+1,steps)].c,spine[Math.max(0,k-1)].c);
      spine[k].V=norm(cross(dir,X));
    }
    m.loft('hair',spine,{n:16,tile:.17,weights:k=>weights(k/steps)});
    const cuff=[0,.002,.005,.013,.016,.018].map((d,i)=>{
      const r=[.018,.022,.021,.021,.022,.018][i]*HS;
      return {c:add(tie,[0,0,-d]),U:X,V:[0,-1,0],ru:r,rv:r*.93};
    });
    m.loft('band',cuff,{n:16,bone:BI.Head,tile:.12});
    for (let j=0;j<36;j++) {
      const angle=j*2.4, length=.007+.042*rnd(), fan=.73+.38*rnd();
      const pts=spine.map(({c,ru,rv,V},k)=>{
        const t=k/steps, a=angle+.63*Math.sin(t*PI);
        const f=fan*ss(.025,.19,t), split=ss(.55,1,t);
        return add(add(c,mul(V,Math.sin(a)*(rv*f+.014*split))),
                   [Math.cos(a)*(ru*f+.016*split),-length*split,0]);
      });
      card(pts,.017,.0015,.31*Math.cos(angle),weights);
    }
  }
  if (cardStyle) {
    // most card triangles must face the way their normals point (standing cards sit edge on to the normal, so not all)
    console.log(`${sp.name}: hair cards face out ${facing.out}, in ${facing.in}`);
    if (facing.out <= 4 * facing.in) throw new Error(`${sp.name}: hair cards wound inward (${facing.out} triangles face out, ${facing.in} in): double-sided shading would light them from inside`);
  }
  if (!cardStyle && (hairCut === 'crop' || hairCut === 'long' || hairCut === 'ponytail' || hairCut === 'spiky')) { scalp(1.05, 0.004, sp.name.length); clumps(hairCut === 'crop' ? 4 : 3, 0.085 * HS, 0.03 * HS, hairCut === 'ponytail' ? 0.9 : 0.6, sp.name.length); }
  if (!cardStyle && hairCut === 'spiky') {
    for (let i = 0; i < 13; i++) {
      const th = (i / 13) * PI * 2, ph = 0.35 + 0.45 * ((i * 7) % 5) / 5, dir = norm([Math.cos(th) * Math.sin(ph), Math.cos(ph) + 0.25, Math.sin(th) * Math.sin(ph) - 0.35]);
      const base = add(hc, [dir[0] * R * 0.85, dir[1] * HY * 0.8, dir[2] * RZ * 0.85]);
      m.cone('hair', base, add(base, mul(dir, 0.085 * HS)), 0.035 * HS, { weights: () => [[BI.Head, 1]], n: 7, bend: [0, -0.01, -0.02] });
    }
  }
  if (!cardStyle && hairCut === 'mohawk') {
    m.loft('stubble', shell(0.3, 1.0, 1.015, 0.002, 7), { n: 28, bone: BI.Head, tile: 0.25 }); m.loft('stubble', shell(-0.5, 0.32, 1.015, 0.002, 6), { n: 18, arc: [BACK - 2.05, BACK + 2.05], bone: BI.Head, tile: 0.25 });
    for (let i = 0; i < 7; i++) {
      const u = i / 6, ang = lerp(0.55, -1.75, u), dir = norm([0, Math.cos(ang) * 0.9 + 0.1, Math.sin(ang) + 0.15]);
      const base = add(hc, [0, Math.cos(ang) * HY * 0.86, Math.sin(ang) * RZ * 0.86]);
      const h = (0.12 + 0.06 * Math.sin(u * PI)) * HS * (sp.mohawk ?? 1);
      m.cone('hair', base, add(base, mul(dir, h)), 0.034 * HS, { ratio: 0.45, U: [0, -dir[2], dir[1]], V: X, weights: () => (u > 0.6 ? [[BI.Head, 0.6], [BI.HairA, 0.4]] : [[BI.Head, 1]]), n: 8, bend: [0, -0.01, -0.035] });
    }
  }
  if (hairCut === 'long') { // a fall of hair down the back to the shoulder blades, with clumps
    const ya = hc[1] + 0.02, yb = yC + 0.06;
    const rr = ys(yb, ya, 0.03).reverse().map((y, i) => {
      const t = ss(ya, yb, y), hr = headRing(Math.max(-0.75, (y - hc[1]) / HY), 1.08, 0.01);
      hr.c = [0, y, hc[2] - 0.035 - 0.05 * t]; hr.ru = Math.max(hr.ru, R * (0.95 + 0.25 * t)); hr.rv = Math.max(hr.rv * 0.9, RZ * 0.7);
      hr.mod = (a) => 1 + 0.07 * Math.sin(a * 11 + i * 0.3) * t; return hr;
    });
    m.loft('hair', rr, { n: 26, arc: [BACK - 1.55, BACK + 1.55], weights: (k, P) => hairW(P), tile: 0.3 });
  }
  if (!cardStyle && hairCut === 'ponytail') {
    const a = add(hc, [0, HY * 0.55, -RZ * 0.85]), b = add(a, [0, -0.13, -0.06]), c = add(b, [0, -0.16, 0.0]);
    m.capsule('band', add(a, [0, 0, 0.01]), add(a, [0, -0.012, -0.012]), 0.026 * HS, 0.026 * HS, { bone: BI.Head, n: 12, caps: 2 });
    m.capsule('hair', a, b, 0.034 * HS, 0.042 * HS, { weights: (t) => [[BI.Head, 1 - t], [BI.HairA, t]], n: 12, caps: 3, ratio: 0.8, mod: (an) => 1 + 0.08 * Math.sin(an * 6) });
    m.capsule('hair', b, c, 0.042 * HS, 0.012 * HS, { weights: (t) => [[BI.HairA, 1 - t], [BI.HairB, t]], n: 12, caps: 3, ratio: 0.8, mod: (an) => 1 + 0.08 * Math.sin(an * 6) });
  }
  if (hairCut === 'highfade') {
    // Follow the forehead into the temples and dip behind each ear.
    // The first ring is just under the skin to seal the edge in profile.
    const line = a => .115 + .34*ss(.20,.68,Math.sin(a)) - .36*ss(.12,.94,-Math.sin(a))
                       + .012*Math.cos(4*a);
    const edge = (v,e) => Math.sign(v)*Math.abs(v)**(2/e);
    const root = (a,t,offset) => {
      const r = headRing(t,1,offset);
      return add(r.c,[r.ru*edge(Math.cos(a),r.e),0,r.rv*edge(Math.sin(a),r.e)]);
    };
    const fade = ys(0,1,.1).map(f=>({
      ...headRing(lerp(-.4,.54,f)),
      surface:a=>root(a,lerp(line(a)-.17+.17*ss(.1,.62,Math.sin(a)),line(a)+.035,f),
                      lerp(-.001,.0012,ss(0,.55,f)))
    }));
    m.loft('stubble',fade,{n:64,bone:BI.Head,tile:.15});
    // Blend the fitted base into a softly squared, slightly slanted high top.
    const crown = [[.60,1.018,.99],[.72,1.024,.998],[.84,1.03,1],[.96,1.044,1.004],
      [1.075,1.049,1.003],[1.15,1.035,.991],[1.208,.99,.948],[1.25,.91,.873],
      [1.273,.79,.75],[1.287,.61,.59],[1.295,.425,.41],[1.3,.22,.21],[1.301,.001,.001]];
    function top(a,t,w,d) {
      const x=w*edge(Math.cos(a),2.52), z=d*edge(Math.sin(a),2.52);
      const k=1+ss(.36,.94,t)*(.017*Math.sin(23*a+t*5)+.012*Math.cos(13*a-t*7)+.011*Math.cos(31*a+t*2));
      return add(hc,[R*x*k+.004*t, HY*(t+ss(.65,1.25,t)*(.039*z+.021*x)), RZ*z*k-.004]);
    }
    const base = ys(0,1,.125).slice(0,-1).map(f=>({
      ...headRing(lerp(.12,.6,f)),surface:a=>{
        const t=lerp(line(a),.60,f), blend=ss(.04,1,f);
        const p=root(a,t,lerp(.0025,.004,ss(0,.45,f)));
        const q=top(a,t,1.018-.05*(.60-t),.99-.066*(.60-t));
        // The crown is narrower than the skull at some angles. Keep
        // the blend outside the scalp even where the curl noise dips.
        const x=lerp(p[0],q[0],blend), z=lerp(p[2],q[2],blend);
        const radius=(x,z)=>Math.hypot(x,z-hc[2]);
        const k=Math.max(1,radius(p[0],p[2])/radius(x,z));
        return [x*k,p[1],hc[2]+(z-hc[2])*k];
      }
    }));
    m.loft('hair',[...base,...crown.map(([t,w,d])=>({
      c:add(hc,[0,HY*t,0]),U:X,V:Z,ru:R*w,rv:RZ*d,surface:a=>top(a,t,w,d)
    }))],{n:76,bone:BI.Head,
      // Keep the grain continuous where the scalp rings meet the high top.
      uvFn:(p,k,j,n)=>{
        // Continue over the flat crown by radius as height stops changing.
        const cap=k>=base.length ? Math.max(0,.99-crown[k-base.length][1])*R : 0;
        return [3*j/n,(p[1]-hc[1]+cap)/.19];
      }});
    // Overlapping curls anchored just inside the rounded shoulder.
    for (let j=0;j<85;j++) {
      const a=2*PI*(j+.25*Math.sin(7*j))/85, i=5+(j*2%5);
      const p=top(a,...crown[i]), r=.0068+.0018*Math.sin(j*13);
      m.ellipsoid('hair',add(p,[-.002*Math.cos(a),-.002,-.002*Math.sin(a)]),
                  r,r*1.2,r,{n:6,steps:4,bone:BI.Head});
    }
    const ear = headSection(head.layout,head.layout.yE-.016*HS);
    for (const s of [-1,1])
      m.ellipsoid('metal',[s*(ear.w*.93+.008*HS),head.layout.yE-.047*HS,ear.cz-.012*HS],
                  .005,.006,.006,{n:9,steps:5,bone:BI.Head});
  }
  if (hairCut === 'beanie') {
    m.loft('hat', shell(0.22, 1.0, 1.1, 0.012, 10, { mod: (t) => (a) => 1 + 0.012 * Math.sin(a * 24) }), { n: 32, bone: BI.Head, tile: 0.25 });
    m.loft('hat', [headRing(0.18, 1.12, 0.016), headRing(0.22, 1.14, 0.02), headRing(0.36, 1.13, 0.018), headRing(0.41, 1.1, 0.012)], { n: 32, bone: BI.Head, tile: 0.25 });
  }
  if (hairCut === 'cap' || hairCut === 'capback') {
    scalp(1.05, 0.004, 5);
    m.loft('hat', shell(0.25, 1.0, 1.1, 0.012, 9), { n: 32, bone: BI.Head, tile: 0.25 });
    const fwd = hairCut === 'cap' ? 1 : -1, y = hc[1] + HY * 0.3;
    m.ellipsoid('hat', [0, y, hc[2] + fwd * RZ * 1.18], 0.09 * HS, 0.008, 0.075 * HS, { bone: BI.Head, steps: 4, n: 18, e: 2.4 });
  }
  if (hairCut === 'tophat') {
    scalp(1.05, 0.004, 7);
    const y0 = hc[1] + HY * 0.45;
    m.loft('hat', [[0, 0.002, 0.002], [0, 1.0, 1.0], [0.02, 1.0, 1.0], [0.2, 0.95, 0.95], [0.23, 1.0, 1.0], [0.235, 0.9, 0.9], [0.236, 0.002, 0.002]].map(([dy, k, kk]) => ({ c: [0, y0 + dy * HS, hc[2] - 0.01], U: X, V: Z, ru: R * 0.92 * k, rv: RZ * 0.92 * kk, e: 2.2 })), { n: 28, bone: BI.Head, tile: 0.3 });
    m.loft('band', [{ c: [0, y0 + 0.025 * HS, hc[2] - 0.01], U: X, V: Z, ru: R * 0.935, rv: RZ * 0.935 }, { c: [0, y0 + 0.055 * HS, hc[2] - 0.01], U: X, V: Z, ru: R * 0.93, rv: RZ * 0.93 }], { n: 28, bone: BI.Head, tile: 0.3 });
    m.ellipsoid('hat', [0, y0 + 0.004, hc[2] - 0.01], R * 1.55, 0.008, RZ * 1.4, { bone: BI.Head, steps: 4, n: 28, e: 2.2 });
  }
  if (hairCut === 'hardhat' || hairCut === 'helmet') {
    if (hairCut === 'hardhat') scalp(1.04, 0.003, 9);
    m.loft('helmet', shell(hairCut === 'helmet' ? -0.25 : 0.1, 1.0, hairCut === 'helmet' ? 1.2 : 1.17, 0.014, 10, { mod: (t) => (a) => 1 + 0.035 * gauss(wrapA(a - FRONT), 0.18) * ss(0.2, 0.7, t) }), { n: 32, bone: BI.Head, tile: 0.3 });
    if (hairCut === 'hardhat') m.ellipsoid('helmet', [0, hc[1] + HY * 0.12, hc[2] + 0.01], R * 1.42, 0.01, RZ * 1.38, { bone: BI.Head, steps: 4, n: 28, e: 2.3, mod: (a) => 1 + 0.25 * Math.pow(Math.max(0, Math.sin(a)), 3) });
    if (hairCut === 'helmet') { // a visor bar and cheek guards
      m.loft('helmet', [headRing(-0.05, 1.24, 0.02), headRing(0.08, 1.26, 0.022)], { n: 24, arc: [FRONT - 1.3, FRONT + 1.3], bone: BI.Head, tile: 0.3 });
      m.loft('glow', [headRing(0.08, 1.235, 0.019), headRing(0.2, 1.22, 0.018)], { n: 24, arc: [FRONT - 1.0, FRONT + 1.0], bone: BI.Head, tile: 0.3 });
      for (const sd of [1, -1]) m.ellipsoid('helmet', [sd * R * 0.98, hc[1] - 0.05 * HS, hc[2] + 0.03], 0.03 * HS, 0.06 * HS, 0.07 * HS, { bone: BI.Head, steps: 5, n: 12 });
    }
  }
  if (sp.headband) {
    // Narrow folds converge on the knot at the back. Carry their height
    // around the temple so the lower edge stays above the eyebrows.
    const folds = [.004,.008,.006,.009,.006,.008,.009,.004];
    const band = [-.02,-.016,-.011,-.006,.003,.009,.015,.02].map((dy,i) => {
      const r = headRing(.42+dy/HY,1.09,folds[i]);
      r.surface = a => {
        const back = (1-Math.sin(a))*.5;
        const wave = .0028*Math.cos(3*a+.4) + .0016*Math.sin(5*a+i*.28);
        const lift = wave + .003*back - dy*back*.23;
        const d = r.mod(a) + .014*Math.sin(6*a+i*1.6) + .009*Math.cos(10*a-i);
        return add(r.c,[d*r.ru*Math.cos(a),lift,d*r.rv*Math.sin(a)]);
      };
      return r;
    });
    m.loft('band',band,{n:48,bone:BI.Head,tile:.3});
  }

  // ── arms: deltoid, biceps and triceps, elbow, forearm, wrist; sleeves are a layer over them ──
  const armR = 0.05 * AR * (0.8 + 0.2 * W);
  // the top of the arm (the deltoid's crown) meets the slope of the shoulder; higher, the arm's dome stood above the
  // shoulder line as a ball (a puffed sleeve on a jacket or gi)
  const ARM_TOP = contour ? .046 : .028;
  const sleeve = sp.sleeves ?? (top === 'longsleeve' || top === 'hoodie' ? 'long' : top === 'tee' ? 'short' : 'none');
  const outerSleeve = outer && (sp.outerKind ?? 'jacket') !== 'vest' && sp.outerKind !== 'hivis';
  const armRad = (y) => { // [radius side to side, radius front to back]
    const top0 = ySh + ARM_TOP, d = (top0 - y);
    const k = lerp(0.25, 1.22, ss(0, 0.045, d)) // the shoulder cap
      + 0.12 * gauss(y - (ySh - 0.04), 0.04) // deltoid
      + lerp(0, -0.2, ss(ySh - 0.02, yEl + 0.02, y)) // down to the elbow
      + 0.13 * gauss(y - (yEl - 0.07), 0.05) // forearm
      - 0.3 * ss(yEl - 0.07, yWr + 0.01, y); // the wrist
    // Deltoid, biceps, elbow pinch and the long forearm taper.
    const form = contour ? .112*G(y-ySh+.043,.054) - .062*G(y-ySh+.10,.032)
      + .12*G(y-ySh+.156,.052) - .12*G(y-yEl,.035)
      + .087*G(y-yEl+.078,.055) - .083*G(y-yWr-.032,.052) : 0;
    if (!contour) return [armR * k * 1.05, armR * k];
    const taper = (1-.17*ss(yEl+.04,yEl-.08,y)) *
      (sp.lod ? 1 : 1-.104*ss(ySh-.031,ySh-.139,y)*ss(yEl-.085,yEl+.04,y));
    return [armR * (k+form) * 1.015 * taper, armR * (k+1.2*form) * taper];
  };
  const armMod = (y) => (a) => 1 + 0.1 * gauss(y - (ySh - 0.13), 0.05) * gauss(wrapA(a - FRONT), 0.6) + 0.06 * gauss(y - (ySh - 0.12), 0.06) * gauss(wrapA(a - BACK), 0.8);
  for (const sx of [1, -1]) {
    const ax = sx * sw;
    const sleeveFolds = (y,a) => {
      const side = sx > 0 ? a : PI-a;
      if (sp.name === 'bolt')
        return .09*tuckFold(y-ySh+.059,side-.49,.035) + .072*tuckFold(y-ySh+.046,side+.72,-.035);
      return .102 * tuckFold(y-yEl-.089,side-.13,.048) +
             .087 * tuckFold(y-yEl-.029,side-.82,-.039) +
             .079 * tuckFold(y-yEl+.033,side-1.15,.036);
    };
    const ringA = (y, k = 1, add = 0, fl = null) => {
      // Roll the upper-arm rings toward the clavicle. Cloth follows
      // the same dome and loses its padding as it enters the torso.
      if (!sp.lod && y > ySh-.024) {
        const t = (y-ySh+.024)/(.024+ARM_TOP);
        const w = Math.sqrt(Math.max(.002,1-t*t));
        const [ru,rv] = armRad(ySh-.024);
        return {c:[ax+sx*(.006-.068*t*t),y,.004-.008*t],U:X,V:Z,
          ru:(ru*k+add)*w,rv:(rv*k+add)*w,e:2.1,mod:armMod(y)};
      }
      const [ru, rv] = armRad(y); return { c: [ax + sx * 0.008 * gauss(y - ySh, 0.05), y, 0.004], U: X, V: Z, ru: ru * k + add, rv: rv * k + add, e: 2.15, mod: fl ? (a) => armMod(y)(a) + folds(y, a, fl) + (contour && outerSleeve ? sleeveFolds(y,a) : 0) : armMod(y) }; };
    const yTop = ySh + ARM_TOP, yWristEnd = yWr - 0.005;
    const sleeveEnd = sleeve === 'cut' ? ySh - .119 : sleeve === 'three' ? yEl - 0.09 : outerSleeve || sleeve === 'long' ? yWr + 0.03 : sleeve === 'short' ? ySh - 0.15 : yTop;
    const sFolds = [[yEl + 0.04, 0.05, 0.012, BACK, 0.9], [yEl - 0.0, 0.045, 0.012, FRONT, 0.6], [yEl - 0.035, 0.04, 0.012, BACK, 0.9], [yEl + 0.08, 0.03, 0.014, null], [yWr + 0.06, 0.035, 0.012, null]];
    // Leave a full deltoid between the clavicle and the rigid cuff.
    const deltoidEnd = ySh-.12;
    const skinY = ys(yWristEnd, joinedArms ? deltoidEnd : Math.min(yTop, sleeveEnd + 0.02), sp.lod ? .02 : .012).reverse();
    if (joinedArms) {
      const g = m.group('skin'), n = perimeter, steps = 10;
      // Match each pair of border edges to one edge on the arm. Keep
      // the extra resolution local to the deltoid and out of the forearm.
      const armCount = n/2;
      const point = i => g.pos.slice(i*3,i*3+3);
      const start = g.pos.length/3;
      m.loft('skin',skinY.map(y => ringA(y)),{n:armCount,weights:(k,p)=>armW(p),tile:.3});
      const border = j => shoulderEdge(sx,j);
      const end = j => start + (sx>0 ? j : (armCount*1.5-j)%armCount);
      const armPoint = j => j%2 ? mul(add(point(end((j-1)/2)),point(end((j+1)/2))),.5) : point(end(j/2));
      // Round the cap over the shoulder pivot while keeping the hollow
      // under the arm. Blend into the arm's weights before the leather cuff.
      const rows = [Array.from({length:n},(_,j)=>border(j))];
      for (let k=1;k<steps;k++) {
        const t=k/steps, row=[];
        for (let j=0;j<n;j++) {
          const a=2*PI*j/n, c=Math.cos(a), z=Math.sin(a);
          const from=point(border(j)), to=armPoint(j);
          const pit = Math.max(0,-c)**2;
          const mid = [ax+sx*(.023+.086*c+.035*pit), ySh-.032+.093*c+.019*pit, .003+.128*z];
          const p=from.map((x,d)=>lerp(x,to[d],t)+4*t*(1-t)*(mid[d]-(x+to[d])*.5));
          // The deltoid crests just outside the socket. Let its lateral
          // head turn down early, before it tapers into the upper arm.
          const cap = ss(-.36,.93,c);
          const u = 1-t;
          const arc = (d,a,b) => from[d]*u*u*u+3*t*u*(a*u+b*t)+to[d]*t*t*t;
          p[0] = lerp(p[0],arc(0,ax+sx*.070,ax+sx*.166),cap);
          p[1] = lerp(p[1],arc(1,ySh+.082,ySh+.004),cap);
          // Pull in the posterior head and let the clavicle carry the
          // cap until the muscle wraps down toward the arm band.
          p[2] *= 1 - (.016+.085*Math.max(-z,0))*4*t*u;
          // Cancel the slope of the weight curve at the arm seam.
          // At t=1 the derivative of the first term is 1+cap.
          const f=lerp(t*t*(2-t),t*t,cap) + (1+cap)*t*t*t*t*(1-t);
          const capWeight = 2.30*f*(1-f)*ss(-.68,.08,c);
          const w=[...torsoW(from,a).map(([b,v])=>[b,v*(1-f)]),...armW(to).map(([b,v])=>[b,v*f])];
          for (const weight of w) weight[1] *= 1-capWeight;
          w.push([BONE_NAMES.length+(sx>0 ? 0 : 1),capWeight]);
          row.push(g.pos.length/3);
          m.raw('skin',[{p,w,n:[0,0,0],uv:[j/n,t*.48]}],[]);
        }
        rows.push(row);
      }
      rows.push(Array.from({length:n},(_,j)=>end(Math.floor(j/2))));
      for(let k=0;k<steps;k++) for(let j=0;j<n;j++) {
        const q=(j+1)%n, a=rows[k][j], b=rows[k][q], c=rows[k+1][q], d=rows[k+1][j];
        g.idx.push(...(sx>0 ? [a,b,c] : [a,c,b]));
        if (c!==d) g.idx.push(...(sx>0 ? [a,c,d] : [a,d,c]));
      }
      // Relax the rectangular opening into the round upper arm.
      for(let pass=0;pass<8;pass++) {
        const next=[];
        for(let k=1;k<steps;k++) for(let j=0;j<n;j++) {
          const row=rows[k], i=row[j];
          const sum=add(add(point(row[(j+n-1)%n]),point(row[(j+1)%n])),
            add(point(rows[k-1][j]),point(rows[k+1][j])));
          next.push([i,add(mul(point(i),.5),mul(sum,.125))]);
        }
        for(const [i,p] of next) g.pos.splice(i*3,3,...p);
      }
      // Share area-weighted normals with the torso and arm, including
      // both copies of the UV seam at the outer edge of each loft.
      const normals=new Map(rows.flat().map(i=>[i,[0,0,0]]));
      const seams = [[start,start+armCount]];
      if (sx>0) for(const j of [0,n/2]) seams.push([border(j),border(j)+32]);
      for(const [,v] of seams) normals.set(v,[0,0,0]);
      for(let i=0;i<g.idx.length;i+=3) {
        const [a,b,c]=g.idx.slice(i,i+3);
        const fn=cross(sub(point(b),point(a)),sub(point(c),point(a)));
        for(const v of [a,b,c]) if(normals.has(v)) normals.set(v,add(normals.get(v),fn));
      }
      for(const [a,b] of seams) {
        const v=add(normals.get(a),normals.get(b));
        normals.set(a,v);
        normals.set(b,v);
      }
      for(const [i,v] of normals) g.nrm.splice(3*i,3,...norm(v));
    } else if (skinY.length > 1) m.loft('skin', skinY.map((y) => ringA(y)), { n: 20, weights: (k, P) => armW(P), tile: 0.3 });
    if (sleeveEnd < yTop) {
      const mat = outerSleeve ? 'outer' : shirtMat, th = outerSleeve ? 0.013 : 0.01;
      const yy = ys(sleeveEnd, yTop, contour && outerSleeve ? .012 : .018).reverse();
      const rr = yy.map((y) => ringA(y, 1.06, th, sFolds));
      rr.push({ ...ringA(sleeveEnd, 1.08, th + 0.006), c: [ax, sleeveEnd - 0.005, 0.004] }); // the cuff
      m.loft(mat, rr, { n: 22, weights: (k, P) => armW(P), tile: 0.4 });
      if (outerSleeve && sleeve !== 'long') { /* the jacket hides the shirt sleeve */ }
    }
    if (sp.lod) { // Bridge the coarser shoulder rings on spectators.
      const dm = top === 'none' || top === 'tank' ? (outerSleeve ? 'outer' : 'skin') : outerSleeve ? 'outer' : shirtMat, th = dm === 'skin' ? 0 : dm === 'outer' ? 0.004 : 0.004;
      m.ellipsoid(dm, [ax - sx*.024, ySh - .002, .004], armR * 1.43 + th, 0.052 + th, armR * (dm === 'skin' ? 1.06 : 0.96) + th, { weights: (k, P) => { const t = ss(ySh + 0.07, ySh - 0.03, P[1]) * ss(sw - 0.06, sw + 0.03, Math.abs(P[0])); return [[BI.Chest, 1 - 0.7 * t], [BI['UpperArm' + (sx > 0 ? 'L' : 'R')], 0.7 * t]]; }, steps: 7, n: 16, e: 2.2 });
    }
    if (contour && !sp.lod) {
      // Cuffs share the same bone blend as the sleeve they are sewn to.
      const binding = (mat, y, width, ease, flare=0) => {
        const rings = [0,.12,.86,1].map((t,i) =>
          ringA(y-width*t, 1.06, ease + flare*t + (i === 1 || i === 2 ? .004 : 0), sFolds));
        m.loft(mat,rings,{n:20,weights:(k,p)=>armW(p),tile:.22});
      };
      if (sp.name === 'bolt') {
        // Turn the cuff back inside the sleeve. The raised guard exposes
        // this underside between the outer trim and the bare upper arm.
        const hem = [[.041,.015],[.035,.020],[.002,.022],[-.007,.020],
                     [-.010,.015],[-.010,.004],[-.006,-.010]];
        m.loft('belt',hem.map(([dy,ease])=>ringA(sleeveEnd+dy,1.06,ease,sFolds)),
          {n:22,weights:(k,p)=>armW(p),tile:.22});
        binding('band', sleeveEnd+.032,.017,.025);
        binding('band', yWr+.108,.102,.011);
        for (let j=0;j<3;j++) binding('wrap',yWr+.097-.025*j,.009,.016);
      } else if (sp.name === 'grit') {
        const cuff = [[0,-.008],[0,.003],[.004,.006],[.05,.006],[.054,.003],[.054,-.008]];
        m.loft('harness',cuff.map(([d,r])=>ringA(deltoidEnd-.007-d,1,r)),
          {n:32,weights:(k,p)=>armW(p),tile:.22});
        m.loft('metal',[[0,.004],[.003,.009],[.015,.009],[.018,.004]].map(([d,r])=>ringA(deltoidEnd-.025-d,1,r)),
          {n:32,weights:(k,p)=>armW(p),tile:.22});
        binding('harness', yEl-.039,.188,.009,.003);
        for (let j=0;j<3;j++) binding('metal', yEl-.048-.074*j,.016,.014);
      } else if (sp.name === 'vex') {
        binding('trim', ySh-.039,.041,.019);
        binding('glow', ySh-.097,.009,.018);
        binding('glove', yEl-.09,.143,.025,-.004);
        binding('glow', yWr+.085,.011,.026);
      } else if (sp.name === 'tempo') {
        const side = sx>0 ? 0 : PI;
        for (const [mat,a,b] of [['pants',-.38,.38],['wrap',-.28,.08],['hat',.14,.27]]) {
          const rr = ys(yWr+.069,ySh+.025,.012).reverse().map(y=>ringA(y,1.06,mat === 'pants' ? .015 : .017,sFolds));
          m.loft(mat,rr,{arc:[side+a,side+b],n:5,weights:(k,p)=>armW(p),tile:.29});
        }
        binding('pants',yWr+.076,.062,.016,-.007);
        binding('band',yWr+.052,.011,.018);
      } else {
        // Turn the leather back over the cuff, then taper into the
        // glove with the palm's hand/forearm blend at the wrist.
        const gauntlet = [[.076,.064,.061],[.045,.062,.059],[.024,.059,.056],
          [.021,.055,.052],[.021,.044,.046],[.011,.041,.044],[-.006,.033,.041],
          [-.016,.022,.039],[-.018,.016,.032]];
        m.loft('glove',gauntlet.map(([dy,ru,rv])=>({
          c:[ax,yWr+dy,.003],U:X,V:Z,ru,rv,e:2.35
        })),{n:22,weights:(k,p)=>armW(p),tile:.2});
        binding('glove', yEl-.104,.145,.021);
        binding('metal', yEl-.096,.032,.023);
        binding('metal', yWr+.078,.012,.026);
      }
    }
    if (sp.name === 'mara') {
      // A continuous curved epaulette. The inner end seats against the
      // collar and the outside rolls down over the sleeve. Skin the skirt
      // like the sleeve, keeping the crown closer to the clavicle.
      const cap = (r,h) => {
        const c=[ax-sx*.019,ySh+h,.001];
        const ru=.116*r,rv=.093*r;
        return {c,ru,rv,surface:a=>{
          const x=r*Math.cos(a)*sx;
          return [c[0]+sx*.116*x,c[1]-.031*x-.022*x*x-.022*r*r*Math.sin(a)**2,
                  c[2]+rv*Math.sin(a)*(1+.22*x)];
        }};
      };
      const weights=(k,p)=>{
        const t=.32+.68*ss(sw-.102,sw+.057,Math.abs(p[0]));
        return armW(p).map(([b,w])=>[b,b===BI.Chest ? 1-t+t*w : t*w]);
      };
      const shell=(mat,rows)=>m.loft(mat,rows.map(([r,h])=>cap(r,h)),{n:28,weights,tile:.21,flip:false});
      shell('outer',[[.001,.070],[.32,.069],[.62,.065],[.82,.060],[.92,.054]]);
      shell('metal',[[.88,.056],[.90,.059],[.94,.058],[.985,.053],[1,.049],[1,.043]]);
      shell('belt',[[1,.043],[1,.035],[.975,.029],[.89,.024],[.51,.012],[.001,.009]]);
      shell('metal',[[.67,.064],[.68,.066],[.72,.065],[.73,.062]]);
      for(const a of [0,FRONT,PI,BACK]) {
        const p=cap(.805,.061).surface(a);
        m.ellipsoid('metal',p,.007,.006,.007,{weights:()=>weights(0,p),steps:5,n:10});
      }
    } else if (sp.pads) m.ellipsoid(sp.padMat ?? 'pad', [ax + sx * 0.035, ySh + 0.04, 0], 0.085 * (0.8 + 0.2 * W), 0.05, 0.095 * (0.8 + 0.2 * W), { weights: () => [[BI.Chest, 0.4], [BI['UpperArm' + (sx > 0 ? 'L' : 'R')], 0.6]], steps: 6, n: 16, e: 2.4 });
    if (sp.spikes) for (let i = 0; i < 3; i++) { const base = [ax + sx * (0.05 + 0.02 * i), ySh + 0.08 - 0.012 * i, -0.04 + 0.04 * i]; m.cone('buckle', base, add(base, [sx * 0.03, 0.05, 0]), 0.012, { weights: () => [[BI['UpperArm' + (sx > 0 ? 'L' : 'R')], 1]], n: 6 }); }
    if (sp.bracers) m.loft('harness', ys(yWr + 0.02, yEl - 0.04, 0.02).reverse().map((y) => ringA(y, 1.0, 0.005)), { n: 18, weights: (k, P) => armW(P), tile: 0.3 });
    if (sp.wristband) m.loft('band', [ringA(yWr + 0.05, 1.12, 0.008), ringA(yWr + 0.015, 1.12, 0.008)], { n: 16, weights: (k, P) => armW(P), tile: 0.3 });
    // the hand: a palm, four fingers and an opposing thumb, modelled open
    // (the game curls them into a fist); gloves cover the palm and the first finger joints, wraps tape the palm and knuckles
    const sd = sx > 0 ? 'L' : 'R', s = HN, hy = yWr, H = BI['Hand' + sd], F1 = BI['Middle1' + sd], TH = BI['Thumb' + sd], TH2 = BI['Thumb2' + sd];
    const hx = ax - sx * 0.002 * s, palmMat = sp.gloves ? 'glove' : sp.wraps ? 'wrap' : 'skin', tipMat = sp.gloves && !sp.fingerless ? 'glove' : 'skin';
    const yK = hy - 0.092 * s;
    const palm = ys(yK + 0.004 * s, hy + 0.012, 0.01).reverse().map((y) => { const t = ss(hy, yK, y); return { c: [hx, y, 0.003 * s], U: X, V: Z, ru: (0.017 + 0.003 * gauss(t - 0.55, 0.3)) * s, rv: (0.036 + 0.008 * t) * s, e: 3.0, mod: (an) => 1 + 0.12 * gauss(t - 0.35, 0.25) * gauss(wrapA(an - (sx > 0 ? PI : 0)), 0.6) }; });
    palm.push({ c: [hx, yK - 0.002 * s, 0.003 * s], U: X, V: Z, ru: 0.012 * s, rv: 0.034 * s, e: 3 });
    m.loft(palmMat, palm, { n: 20, weights: (k, P) => (P[1] > hy - 0.008 ? [[H, 0.65], [BI['LowerArm' + sd], 0.35]] : P[1] < yK + 0.012 ? [[H, 0.7], [F1, 0.3]] : [[H, 1]]), tile: 0.15 });
    if (sp.wraps) m.loft('wrap', ys(hy - 0.01, hy + 0.06, 0.012).reverse().map((y) => { const r = ringA(Math.min(y, hy + 0.05), 1.05, 0.006); r.c = [ax, y, 0.004]; return r; }), { n: 16, weights: (k, P) => armW(P), tile: 0.15 });
    if (contour && palmMat !== 'skin') {
      // Padding follows the metacarpals, with a separate lobe at each
      // knuckle. Anchor it to the hand so the fingertips can still curl.
      for (const [z,ky,,,r] of FING) {
        const c = [hx+sx*.014*s,hy+(ky+.011)*s,z*s];
        m.ellipsoid(palmMat,c,.012*s,.021*s,r*1.21*s,{bone:H,n:9,steps:5});
        if (!sp.wraps) m.capsule(palmMat, [hx+sx*.016*s,hy-.016*s,z*.68*s], c,
          .004*s,.009*s,{bone:H,n:7,caps:2});
      }
      m.loft(palmMat, [0,.2,.8,1].map(t=>({
        c:[hx,hy+(.01-.032*t)*s,.003*s], U:X,V:Z,
        ru:(.026+.005*Math.sin(PI*t))*s,rv:(.036+.005*Math.sin(PI*t))*s,e:2.63
      })), {bone:H,n:16,tile:.2});
    }
    // Give the bare hand the same four knuckle landmarks as the gloves,
    // with shallow extensor tendons that fan out from the wrist.
    if (!sp.lod && palmMat === 'skin') for (const [z,ky,,,r] of FING) {
      const knuckle = [hx+sx*.013*s,hy+(ky+.009)*s,z*s];
      m.ellipsoid('skin',knuckle,.008*s,.014*s,r*1.05*s,{bone:H,n:9,steps:5});
      m.capsule('skin',[hx+sx*.016*s,hy-.012*s,z*.54*s],knuckle,
        .003*s,.005*s,{bone:H,n:7,caps:2});
    }
    // thenar pad under the thumb
    if (!sp.lod) {
      m.ellipsoid(palmMat,[hx-sx*.011*s,hy-.039*s,.026*s],
        .016*s,.032*s,.019*s,{bone:H,steps:8,n:14});
    } else m.ellipsoid(palmMat, [hx - sx * 0.008 * s, hy - 0.035 * s, 0.024 * s], 0.011 * s, 0.028 * s, 0.014 * s, { bone: H, steps: 5, n: 10 });
    const tips = sp.lod ? null : bonesOf(sp);
    FING.forEach(([fz, ky, l1, l2, r], fi) => {
      const B1 = BI[FINGERS[fi] + 1 + sd], B2 = BI[FINGERS[fi] + 2 + sd];
      const k0 = [hx - sx * 0.003 * s, hy + ky * s, fz * s], tip = add(k0, [0, -(l1 + l2) * s, 0.002 * s]), tj = l1 / (l1 + l2);
      const wf = (t) => { const w2 = ss(tj - 0.06, tj + 0.06, t), wh = 0.6 * ss(0.12, 0.0, t); return [[H, wh], [B1, (1 - w2) * (1 - wh)], [B2, w2 * (1 - wh)]]; };
      const mid = add(k0, [0, -l1 * s, 0.001 * s]);
      const B3 = sp.lod ? B2 : tips.indexOf(FINGERS[fi]+'3'+sd);
      if (sp.lod) {
        const joint = an => 1+.1*Math.max(0,Math.cos(an)*-sx)+.07*G(-1,.12);
        m.capsule(palmMat,k0,mid,r*s*1.12,r*s,{weights:t=>wf(t*tj),n:10,caps:3,rings:4,ratio:.88,mod:joint});
        m.capsule(tipMat,mid,tip,r*s*1.02,r*s*.8,{weights:t=>wf(tj+t*(1-tj)),n:10,caps:3,rings:4,ratio:.85});
      } else {
        // The old rounded ends overlapped at the first crease, leaving
        // a strip of skin through the glove. Share one ring and its
        // weights across the material boundary just past the knuckle.
        const section = ([t,width]) => {
          const c = t<0 ? add(mid,mul(sub(mid,k0),t)) : add(mid,mul(sub(tip,mid),t));
          const ru = r*s*width;
          return {c,U:X,V:Z,ru,rv:ru*.87,e:2.15,t};
        };
        const wrap = palmMat!==tipMat;
        const back = [[-1.23,.18],[-1.14,.86],[-1,1.12],[-.76,1.1],[-.45,1.04],
          [-.25,1.02],[-.12,1.09],[0,1.14],[.11,1.05],[.17,wrap?1.06:.98],[.21,.96]].map(section);
        const pad = [back.at(-1),...[[.35,.92],[.46,.9],[DIP,.93],[.7,.85],[.83,.84],
          [1,.78],[1.08,.7],[1.14,.47],[1.17,.14]].map(section)];
        const surface = (mat,rings,capEnd) => m.loft(mat,rings,{n:10,capEnd,tile:.15,weights:k=>{
          const t = rings[k].t;
          if (t<.3) return wf(t<0 ? (1+t)*tj : tj+t*(1-tj));
          const w = ss(DIP-.18,DIP+.18,t);
          return [[B2,1-w],[B3,w]];
        }});
        if (wrap) {
          surface(palmMat,back,false);
          surface(tipMat,pad,true);
        } else surface(tipMat,back.concat(pad.slice(1)),true);
      }
      m.ellipsoid(palmMat === 'skin' ? 'skin' : palmMat, add(k0, [sx * 0.006 * s, 0.004 * s, 0]), 0.0075 * s, 0.009 * s, 0.0085 * s, { weights: () => [[H, 0.5], [B1, 0.5]], steps: 5, n: 10 });
      if (tipMat === 'skin' && !sp.lod) {
        // Short nail beds sit under the tip silhouette even on the little finger.
        m.ellipsoid('nail',add(tip,[sx*r*.655*s,.007*s,0]),r*.16*s,.0062*s,r*.55*s,
          {bone:B3,steps:5,n:10});
      } else if (tipMat === 'skin') m.ellipsoid('nail', add(tip, [sx * 0.0062 * s, 0.009 * s, 0]), 0.0018 * s, 0.0085 * s, r * s * 0.62, { bone: B2, steps: 4, n: 8 });
    });
    const t0 = add([sp.lod ? hx : ax,hy,0],thumbOffset(sx,s,sp.lod)), t1 = add(t0, [-sx * 0.012 * s, -0.03 * s, 0.022 * s]), t2 = add(t1, [-sx * 0.006 * s, -0.026 * s, 0.012 * s]);
    if (sp.lod) {
      m.capsule(palmMat,t0,t1,.0125*s,.0105*s,{weights:t=>[[H,.5*(1-t)],[TH,1-.5*(1-t)]],n:10,caps:3,rings:3});
      m.capsule(tipMat,t1,t2,.0105*s,.0085*s,{weights:t=>[[TH,1-ss(0,.3,t)],[TH2,ss(0,.3,t)]],n:10,caps:3,rings:3});
    } else {
      // Carry the thumb through a single cuff as well. Its nail sits
      // on the outward plane of the distal segment.
      const axis = norm(sub(t2,t1)), V = norm(cross(axis,[-sx*.36,0,1])), U = cross(V,axis);
      const rings = [[-1,.0125],[-.7,.0128],[-.4,.012],[-.22,.0115],[0,.012],
        [.18,.011],[.27,.0103],[.39,.0098],[.64,.0092],[.85,.009],[1,.0086],
        [1.14,.0072],[1.25,.0048],[1.29,.0014]].map(([t,r])=>({
          c:add(t1,mul(t<0 ? sub(t1,t0) : sub(t2,t1),t)),U,V,ru:r*s,rv:r*s,t
        }));
      const thumb = (mat,rows,capEnd) => m.loft(mat,rows,{n:10,capEnd,tile:.15,weights:k=>{
        const t=rows[k].t, w=ss(-.22,.27,t), h=.5*ss(-.22,-1,t);
        return [[H,h],[TH,1-h-w],[TH2,w]];
      }});
      if (palmMat===tipMat) thumb(tipMat,rings,true);
      else {
        thumb(palmMat,rings.slice(0,7),false);
        thumb(tipMat,rings.slice(6),true);
      }
      if (tipMat==='skin') m.ellipsoid('nail',add(t2,add(mul(axis,-.004*s),mul(U,.0082*s))),
        .00165*s,.007*s,.0058*s,{axis,U,V,bone:TH2,n:10,steps:5});
    }
  }

  // ── legs: thigh, knee, calf, ankle; trousers are a layer over them ──
  const legR = 0.078 * LG * (0.8 + 0.2 * W);
  const legRad = (y) => {
    const k = 1.08 + 0.1 * gauss(y - (yHip - 0.08), 0.08) - 0.38 * ss(yHip - 0.05, yKn + 0.05, y) // thigh to knee
      + 0.14 * gauss(y - (yKn - 0.12), 0.07) // calf
      - 0.34 * ss(yKn - 0.14, yAn + 0.08, y); // ankle
    const form = contour ? .082*G(y-yHip+.19,.09) + .09*G(y-yKn-.075,.058)
      - .066*G(y-yKn,.03) + .117*G(y-yKn+.134,.063) : 0;
    if (sp.champ && y < yKn+.09) {
      // Keep Grit's mass high on the thigh. The calf peaks behind the
      // tibia, tapering toward the Achilles inside the boot.
      const down = yKn-y, shin = ss(-.09,.052,down);
      const belly = G(down-.135,.088), heel = ss(.15,.39,down);
      const radius = k+form;
      return [legR*lerp(radius,.656+.102*belly-.255*heel,shin),
              legR*lerp(k+1.4*form,.72+.087*belly-.31*heel,shin)];
    }
    const taper = sp.champ ? 1-.042*ss(yHip-.19,yHip-.066,y) : 1;
    return [legR * (k+form)*taper, legR * (k+1.4*form) * 1.04];
  };
  const legMod = (y, sx) => (a) => 1 +
    (sp.champ ? G(yKn-y-.14,.09)*(.135*gauss(wrapA(a-BACK),.82)-.084*gauss(wrapA(a-FRONT),.85)) : 0) + 0.07 * gauss(y - (yHip - 0.16), 0.08) * gauss(wrapA(a - (FRONT - sx * 0.4)), 0.7) + 0.08 * gauss(y - (yKn - 0.11), 0.06) * gauss(wrapA(a - BACK), 0.8) + 0.04 * gauss(y - (yHip - 0.12), 0.1) * gauss(wrapA(a - (sx > 0 ? 0 : PI)), 0.6);
  const pantsEnd = bottom === 'trunks' ? yHip - 0.16 : bottom === 'shorts' ? yKn + 0.1 : bottom === 'none' ? yHip + 0.1 : sp.boots ? yAn + 0.2 : yAn + 0.075;
  const loose = bottom === 'gi' ? 0.022 : bottom === 'trunks' ? 0.003 : bottom === 'cargo' ? 0.02 : bottom === 'tight' ? 0.004 : bottom === 'jeans' ? 0.014 : 0.02;
  for (const sx of [1, -1]) {
    const lx = sx * hw;
    // the inner side of each leg stops 5 mm short of the midline (a soft cap): thighs that meet press flat against each
    // other the way flesh and cloth do, instead of passing through and fusing into one column that reads as a skirt
    const innerCap = (ru, m0) => (a) => { const m = m0(a), c = Math.cos(a), inw = -sx * Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.1); if (inw <= 0) return m; const cap = (hw - 0.005) / (ru * inw); return m <= cap ? m : cap + (m - cap) * 0.15; };
    const loosePants = contour && (bottom === 'gi' || bottom === 'joggers');
    const legFolds = (y,a) => {
      const side = sx > 0 ? a : PI-a;
      const knee = y - yKn;
      const ankle = y - pantsEnd;
      return .165 * tuckFold(knee-.084,side-.25,-.064) +
             .122 * tuckFold(knee-.023,side+.77,.051) +
             .086 * tuckFold(knee+.036,side+.64,-.044) +
             (bottom === 'gi'
               ? .141 * tuckFold(ankle-.075,side-.53,.037) + .094 * tuckFold(ankle-.129,side+.42,-.045)
               : .073 * tuckFold(y-yHip+.127,side-1.22,-.048));
    };
    const ringL = (y, k = 1, add = 0, fl = null) => { const [ru, rv] = legRad(y); const R = ru * k + add; return { c: [lx, y, 0.0], U: X, V: Z, ru: R, rv: rv * k + add, e: 2.1, mod: innerCap(R, fl ? (a) => legMod(y, sx)(a) + folds(y, a, fl) + (loosePants ? legFolds(y,a) : 0) : legMod(y, sx)) }; };
    // The pelvis panel closes the waistband. Terminate the leg inside
    // that panel before it reaches the shirt or jacket.
    const yTop = yHip + (sp.lod ? .022 : .07);
    const pFolds = [[yKn + 0.05, 0.05, 0.014, BACK, 0.8], [yKn - 0.01, 0.04, 0.012, BACK, 0.8], [yKn + 0.02, 0.035, 0.014, FRONT, 0.5], [yHip - 0.06, 0.03, 0.015, FRONT + sx * 0.5, 0.5],
      [pantsEnd + 0.05, 0.05, 0.012, null], [pantsEnd + 0.1, 0.04, 0.012, null], [pantsEnd + 0.16, 0.03, 0.015, FRONT, 1]];
    if (bottom === 'cargo') pFolds.push([yHip - 0.25, 0.06, 0.045, sx > 0 ? 0 : PI, 0.45]); // side pockets
    if (pantsEnd > yAn + 0.03) m.loft('skin', ys(yAn + 0.02, pantsEnd + 0.02, 0.025).reverse().map((y) => ringL(y)), { n: 20, weights: (k, P) => legW(P), tile: 0.3 });
    const rr = ys(pantsEnd, yTop, loosePants ? .012 : .022).reverse().map((y) => ringL(y, 1.05, loose + 0.01 * ss(yKn, yAn, y) * (bottom === 'jeans' ? 1 : 0), bottom === 'none' ? null : pFolds));
    if (sp.lod || bottom === 'trunks') for (const ring of rr) {
      const join = ss(yHip-.091,yTop,ring.c[1]);
      ring.c[0] *= 1-.25*join;
      ring.ru *= 1-.29*join;
      ring.rv *= 1-.24*join;
    }
    rr.push({ ...ringL(pantsEnd, 1.08, loose + 0.006), c: [lx, pantsEnd - 0.006, 0] });
    m.loft(bottom === 'none' ? 'skin' : 'pants', rr, { n: 24, weights: (k, P) => legW(P), tile: 0.5 });
    if (sp.name === 'tempo') {
      const side = sx>0 ? 0 : PI;
      for (const [mat,a,b] of [['outer',-.29,.28],['wrap',-.16,.02],['band',.08,.18]]) {
        const stripes = rr.slice(0,-3).map(r=>{
          const rise = mat === 'outer' ? .004 : .007;
          return {...r,ru:r.ru+rise,rv:r.rv+rise};
        });
        m.loft(mat,stripes,{arc:[side+a,side+b],n:5,weights:(k,p)=>legW(p),tile:.34});
      }
    } else if (bottom === 'joggers' || bottom === 'tight') m.loft('band', ys(yHip - 0.35, yHip - 0.02, 0.03).reverse().map((y) => ringL(y, 1.05, loose + 0.003)), { n: 4, arc: sx > 0 ? [-0.12, 0.12] : [PI - 0.12, PI + 0.12], weights: (k, P) => legW(P), tile: 0.3 }); // a side stripe
    if (contour && !sp.lod) {
      const band = (mat,top,height,ease,arc) =>
        m.loft(mat,[0,.14,.85,1].map((t,i)=>ringL(top-height*t,1.07,ease+(i === 1 || i === 2 ? .004 : 0),pFolds)),
               {n:arc?12:20,arc,weights:(k,p)=>legW(p),tile:.3});
      if (sp.name === 'bolt') {
        band('belt',pantsEnd+.029,.036,loose+.008);
        band('band',pantsEnd+.022,.012,loose+.014);
        for (let j=0;j<3;j++) band('wrap',pantsEnd-.01-.02*j,.021,.009);
      } else if (sp.name === 'grit') {
        band('band',pantsEnd+.034,.025,.009);
        // Carry all three layers through the flexion zone. Sample the
        // patella on the same rows so the insert follows the shell.
        const guard = (mat,profile,arc) => m.loft(mat,profile.map(([dy,extra,span])=>{
          const ring = ringL(yKn+dy,1,extra);
          if (span) ring.arc = [FRONT-span,FRONT+span];
          return ring;
        }),{n:arc ? 16 : 24,arc,weights:(k,p)=>legW(p),tile:.24});
        guard('harness',[[.102,-.003],[.102,.006],[.097,.011],[.086,.012],
          [.074,.01],[.054,.011],[.035,.015],[.016,.021],[0,.024],
          [-.016,.021],[-.035,.015],[-.054,.011],[-.074,.01],
          [-.086,.012],[-.097,.011],[-.102,.006],[-.102,-.003]]);
        const front = [FRONT-1.2,FRONT+1.2];
        guard('pad',[[.086,.01,.64],[.079,.018,.85],[.074,.021,.95],
          [.054,.025,1.11],[.035,.032,1.16],[.016,.043,1.18],[0,.049,1.19],
          [-.016,.045,1.18],[-.035,.037,1.16],[-.054,.031,1.08],
          [-.074,.022,.87],[-.082,.018,.66],[-.086,.01,.54]],front);
        guard('metal',[[.035,.031,.47],[.026,.045,.69],[.016,.051,.75],
          [0,.057,.76],[-.016,.053,.75],[-.026,.049,.69],[-.035,.036,.47]],front);
      } else if (sp.name === 'vex') {
        band('glove',yKn-.07,.235,.014);
        band('trim',yKn-.097,.03,.022);
        band('glow',yKn-.149,.011,.021);
      }
      if (sp.name === 'tempo') {
        band('pants',pantsEnd+.064,.072,loose+.007);
        band('hat',pantsEnd+.041,.016,loose+.013);
        // Padded sneaker collar and coloured heel counter.
        band('belt',pantsEnd+.009,.038,loose+.012);
        band('wrap',pantsEnd-.017,.021,loose+.016);
      }
      if (sp.boots && !sp.champ) {
        // Roll the opening back into the calf. An exposed edge here
        // reads as a floating hoop when the shin leans forward.
        const shaft = [[.237,-.007],[.245,.003],[.244,.012],[.239,.016],
                       [.218,.016],[.207,.012],[.175,.014],[.145,.014]];
        m.loft('shoe',shaft.map(([y,ease])=>ringL(yAn+y,1.03,ease)),
               {n:20,weights:(k,p)=>legW(p),tile:.27});
        band('metal',yAn+.232,.011,.018);
      }
    }
    // footwear: a loft heel to toe with a thick sole, boots with a shaft
    const f = B('Foot' + (sx > 0 ? 'L' : 'R')), F = BI['Foot' + (sx > 0 ? 'L' : 'R')], fs = sp.foot ?? 1.12, wsh = (0.82 + 0.18 * W) * fs;
    if (!sp.lod && contour) {
      const bolt = sp.name === 'bolt', grit = sp.name === 'grit', vex = sp.name === 'vex';
      const tempo = sp.name === 'tempo', boot = sp.boots;
      // The ankle sits 4 mm above its bind height in plant_feet. Keep
      // the heel and ball on that plane and bevel only the ends.
      const rubber = grit ? .033 : boot ? .024 : bolt ? .013 : .018;
      const waistLift = boot ? .019 : bolt ? .004 : .009;
      const trim = vex ? 'trim' : tempo ? 'belt' : boot ? 'metal' : 'band';
      const width = wsh * (grit ? 1.05 : boot || bolt ? .93 : 1);
      const sections = [ // z, half width, height above mat, top of upper
        [-.104,.001,.009,.052],[-.099,.038,.003,.088],[-.083,.054,0,.112],
        [-.042,.059,0,.133],[.015,.055,waistLift,.147],[.061,.056,waistLift*.62,.126],
        [.108,.062,0,.102],[.165,.059,0,.080],[.198,.049,0,.069],
        [.218,.035,.004,.061],[.232,.001,.010,.046]
      ];
      const layer = (mat,base,thickness,k) => m.loft(mat,sections.map(([z,w,h])=>({
        c:[lx,h+base+thickness/2,z*fs],U:X,V:Y,ru:w*width*k,rv:thickness/2,e:4
      })),{n:12,bone:F,tile:.28});
      layer('sole',-.004,rubber,1.07);
      layer(tempo ? 'wrap' : boot ? 'belt' : trim,rubber-.007,tempo ? .021 : .011,1.085);
      m.loft('shoe',sections.map(([z,w,h,top])=>{
        const base = h+rubber-.005;
        const height = Math.max(.007,top-base-(bolt ? .015 : 0));
        return {c:[lx,base+height/2,z*fs],U:X,V:Y,ru:w*width,rv:height/2,e:2.65};
      }),{n:16,bone:F,tile:.31});
      // Back of the boot follows the shin. The heel cup stays with the
      // foot through plantar flexion, including the inverted split.
      const top = bolt ? .118 : boot ? yAn+.183 : tempo ? .173 : .198;
      const collar = [[.042,.057,.085,.013],[.086,.064,.096,.006],
                      [top-.022,.062,.071,0],[top,.057,.067,0]];
      const quarter = ([y,ru,rv,z]) => ({c:[lx,y,z],U:X,V:Z,ru:ru*width,rv,e:2.55});
      if (grit) {
        // A single heel-to-cuff surface. Rings either side of the ankle
        // keep the heel on the foot as the shin rolls over the laces.
        const shaft = [[.237,-.007],[.245,.003],[.244,.012],[.239,.016],
          [.218,.016],[.207,.012],[.175,.014],[.145,.016],[.124,.017]];
        const heel = [[.18,.056,.074,0],[.159,.054,.073,.001],
          [.14,.056,.078,.003],[.119,.058,.083,.004],[.098,.06,.089,.004],
          [.083,.061,.091,.003],[.062,.058,.086,.002],[.047,.052,.08,.002]];
        const leather = {n:20,weights:(k,p)=>legW(p),tile:.27};
        m.loft('shoe',shaft.map(([y,ease])=>ringL(yAn+y,1.03,ease)).concat(heel.map(quarter)),leather);
        // Two cinches and brass keepers on the outside of each boot.
        const buckle = sx > 0 ? .27 : PI-.27;
        for (const y of [.211,.15]) {
          const strap = (mat,rows,arc) => m.loft(mat,rows.map(([dy,r])=>ringL(yAn+y+dy,1.03,r)),
            {...leather,n:arc ? 8 : 20,arc});
          strap('harness',[[.019,.012],[.016,.021],[-.016,.021],[-.019,.012]]);
          strap('metal',[[.02,.017],[.015,.026],[-.015,.026],[-.02,.017]],
                [buckle-.29,buckle+.29]);
          strap('belt',[[.009,.028],[-.009,.028]],[buckle-.185,buckle+.185]);
        }
        m.loft('metal',[.237,.228].map(y=>ringL(yAn+y,1.03,.019)),leather);
      } else {
        m.loft('shoe',collar.map(quarter),{n:16,weights:(k,p)=>legW(p),tile:.27});
      }
      // Side panels stay inside the heel at either end. The profiles
      // distinguish the slip-on, plated boots and two high tops.
      const panel = bolt ? [[-.075,.03,.048],[-.034,.064,.069],[.028,.061,.048],[.085,.036,.042]]
        : boot ? [[-.082,.03,.063],[-.045,.062,.081],[.015,.058,.082],[.071,.034,.099]]
        : vex ? [[-.085,.028,.063],[-.057,.061,.090],[.025,.059,.055],[.086,.062,.082],[.143,.03,.06]]
        : [[-.083,.018,.063],[-.065,.049,.080],[-.044,.061,.086],[.021,.058,.062],[.067,.059,.073],[.10,.056,.068],[.135,.021,.050]];
      for (const side of [-1,1]) {
        m.loft(tempo ? 'hat' : trim,panel.map(([z,x,y])=>({
          c:[lx+side*x*width,y,z*fs],U:X,V:Y,ru:.007,rv:boot ? .006 : tempo ? .018 : .01,e:3
        })),{bone:F,n:8,tile:.22});
        if (boot) m.ellipsoid('metal',[lx+side*.062*width,.081,-.022],.008,.014,.014,
                              {bone:F,n:8,steps:4,e:3});
      }
      if (!bolt) for (let j=0;j<4;j++) {
        const z = .061+.022*j;
        m.loft(vex ? 'glow' : 'belt',[-1,-.62,0,.62,1].map(x=>({
          c:[lx+x*.052*width,.128-.011*j-.032*x*x,z*fs+(j%2 ? 1 : -1)*.009*x],
          U:Y,V:Z,ru:.004,rv:vex ? .004 : .006,e:2.7
        })),{bone:F,n:6,tile:.15});
      }
      continue;
    }
    const sh = [[-0.1, 0.034, 0.03], [-0.09, 0.05, 0.06], [-0.04, 0.055, 0.072], [0.03, 0.057, 0.062], [0.1, 0.058, 0.052], [0.16, 0.052, 0.042], [0.2, 0.038, 0.032], [0.225, 0.016, 0.018]];
    m.loft('shoe', sh.map(([z, w, h]) => ({ c: [f[0], 0.022 + h * 0.5, f[2] + z * fs], U: X, V: Y, ru: w * wsh, rv: h * 0.55 * fs, e: 2.6 })), { n: 18, weights: (k, P) => (P[1] > yAn + 0.0 ? [[F, 0.6], [BI['LowerLeg' + (sx > 0 ? 'L' : 'R')], 0.4]] : [[F, 1]]), tile: 0.3 });
    m.loft('sole', [[-0.104, 0.05], [-0.06, 0.06], [0.12, 0.064], [0.2, 0.046], [0.232, 0.02]].map(([z, w]) => ({ c: [f[0], 0.014, f[2] + z * fs], U: X, V: Y, ru: w * wsh * 1.06, rv: 0.016 * fs, e: 3.2 })), { n: 14, bone: F, tile: 0.3 });
    if (contour) {
      // High ankle quarters, tongue and crossed laces bridge the old
      // gap between the shoe vamp and the lower leg during a kick.
      const low = sp.name === 'bolt', high = sp.name === 'vex';
      const top = low ? .119 : .182;
      m.loft('shoe',[[.043,.06,.09,.021],[.092,.067,.094,.016],[top-.012,.061,.064,0],[top,.055,.062,0]]
        .map(([y,ru,rv,z])=>({c:[lx,y,z],U:X,V:Z,ru,rv,e:2.45})),
        {n:16,weights:(k,p)=>legW(p),tile:.25});
      for (let j=0;j<3;j++) {
        const z=.055+.027*j, y=(low?.112:.131)-.016*j;
        m.capsule(high?'glow':low?'band':'belt',[lx-.041,y,z],[lx+.041,y,z+.01],.006,.006,{n:6,caps:1,bone:F});
      }
      m.loft(high?'trim':low?'band':'belt',sh.map(([z,w,h])=>({
        c:[lx,.032,f[2]+z*fs],U:X,V:Y,ru:w*wsh*1.12,rv:.009,e:3
      })),{n:14,bone:F,tile:.3});
    }
    if (sp.boots) m.loft('shoe', ys(yAn - 0.01, yAn + 0.22, 0.03).reverse().map((y) => ringL(y, 1.1, 0.016 + loose * 0.3)).concat([{ ...ringL(yAn - 0.02, 1.15, 0.02), c: [lx, yAn - 0.02, 0.01] }]), { n: 18, weights: (k, P) => legW(P), tile: 0.3 });
  }
  if (!sp.lod) {
    const uv = m.group('skin').uv;
    for (let i=bodyUVEnd+1; i<uv.length; i+=2) uv[i] = .025 + .175*uv[i];
  }
  return { m, world, L: head.layout };
}

/** the face texture each character wears (painted in the head's own mapping, facemesh faceSkinFrame) and its eyes */
function writeFace(sp) {
  const skin = hexRaw(sp.colors.skin), L = faceLayout(skeleton(sp).world.Head, sp);
  const hairCol = sp.hair && sp.hair !== 'none' ? hexRaw(sp.colors.roots ?? sp.colors.hair) : null;
  writeSet(TEX, 'face_' + sp.name, faceSkin({ w: sp.lod ? 256 : 2048, h: sp.lod ? 128 : 1024, skin, L, frame: faceSkinFrame(L), lipMasks, role: sp.name, stubble: sp.stubble, scar: sp.scar,
    war: sp.war ? hexRaw(sp.war) : null, seed: sp.name.length, age: sp.face?.age ?? 0, lip: sp.lip ? hexRaw(sp.lip) : null, hair: hairCol, hairline: sp.hairline ?? (sp.hair === 'mohawk' ? 'mohawk' : sp.hair === 'none' ? null : 'full'),
    brow: hexRaw(sp.colors.brow ?? sp.colors.roots ?? sp.colors.hair), browArch: sp.face?.browArch ?? 1, browThick: sp.face?.browThick ?? 1,
    makeup: sp.face?.makeup ? { shadow: hexRaw(sp.face.makeup.shadow), blush: hexRaw(sp.face.makeup.blush) } : null }), 3.0);
  writeSet(TEX, 'eye_' + sp.name, bake(sp.lod ? 32 : 256, eyePixel(sp.eyes ? hexRaw(sp.eyes) : [0.3, 0.18, 0.08], sp.name.length)), 0.5);
}
// The material table: every garment slot names its fabric, and each fabric has one class, texture set, roughness and its
// glTF material extensions (KHR_materials_sheen / specular / clearcoat / ior / anisotropy), so the file carries the
// shading and the game needs no per-class conversion. Ordinary cloth (cotton, canvas, denim, knit, wool) is matte with a
// soft grazing sheen and little specular; only leather, vinyl, rubber, metal and plastic trims get gloss; skin sits at a
// moderate roughness with skin shading (extras.skin_shading, read by the engine's glTF loading) and a faint sheen.
// rough is the glTF roughness factor: it multiplies the texture's own roughness (cloth sets about 0.88, leather about
// 0.5, skin about 0.58), so the effective values are: cloth 0.85-0.95, leather 0.45-0.6, vinyl about 0.3, skin about 0.55.
export const FABRICS = {
  cotton: { cls: 'cloth', set: 'fab_cloth', rough: 1, normal: 0.45 },
  canvas: { cls: 'cloth', set: 'fab_gi', rough: 1, normal: 0.6 },
  denim: { cls: 'cloth', set: 'fab_denim', rough: 1, normal: 0.5 },
  knit: { cls: 'cloth', set: 'fab_knit', rough: 1, normal: 0.5 },
  wool: { cls: 'cloth', set: 'fab_knit', rough: 1, normal: 0.4 },
  leather: { cls: 'leather', set: 'fab_leather', rough: 1, normal: 0.6 },
  vinyl: { cls: 'leather', set: 'fab_leather', rough: 0.6, normal: 0.3 },
  rubber: { cls: 'rubber', set: 'fab_cloth', rough: 0.75, normal: 0.3 },
  metal: { cls: 'metal', set: 'paint_metal', rough: 0.4, metal: 1 },
  plastic: { cls: 'gloss', set: 'fab_leather', rough: 0.3, metal: 0 },
  skin: { cls: 'skin', set: 'fab_skin', rough: 0.95, normal: 0.7 },
  eye: { cls: 'eye', set: null, rough: 1, metal: 0 },
  cavity: { cls: 'rubber', set: null, rough: 1, metal: 0 },
  enamel: { cls: 'enamel', set: null, rough: 0.3, metal: 0 },
  hair: { cls: 'hair', set: 'fab_hair', rough: 1, normal: 1.2 },
  brows: { cls: 'fur', set: 'fab_hair', rough: 1, normal: 0.6 },
  hairCard: { cls: 'hair', set: 'hair_card', rough: 1, normal: 0.4 },
};
const FAB_OF = { cloth: 'cotton', gi: 'canvas', denim: 'denim', knit: 'knit', leather: 'leather', vinyl: 'vinyl', wool: 'wool' };
/** the glTF extensions (and extras) for a material class and its base colour */
function shading(cls, tint, sp) {
  const t = tint ?? [1, 1, 1], ext = {};
  if (cls === 'cloth') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((c) => 0.01 + 0.25 * c), sheenRoughnessFactor: 0.9 }; ext.KHR_materials_specular = { specularFactor: 0.12 }; }
  if (cls === 'skin') {
    const sk = hexRaw(sp.colors.skin), dark = 1 - (sk[0] + sk[1] + sk[2]) / 3;
    ext.KHR_materials_sheen = { sheenColorFactor: [0.05 + 0.18 * t[0], 0.02 + 0.08 * t[1], 0.015 + 0.05 * t[2]], sheenRoughnessFactor: 0.65 };
    ext.KHR_materials_specular = { specularFactor: 0.5 }; ext.KHR_materials_ior = { ior: 1.4 };
    return { ext, extras: { skin_shading: { scatter: [lerp(1, 0.9, dark), lerp(0.36, 0.3, dark), lerp(0.24, 0.2, dark)], wrap: 0.26, translucency: lerp(0.38, 0.22, dark) } } };
  }
  if (cls === 'hair') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((c) => 0.02 + 0.15 * c), sheenRoughnessFactor: 0.6 }; ext.KHR_materials_specular = { specularFactor: 0.15 }; ext.KHR_materials_anisotropy = { anisotropyStrength: 0.3, anisotropyRotation: PI / 2 }; } // a strong anisotropic lobe on many crossed cards blows out against a low sun
  // brows and lashes: no anisotropy (their strips have no clean texture direction: a derivative tangent frame there goes
  // degenerate, and one bad value blooms over the whole face)
  if (cls === 'fur') { ext.KHR_materials_sheen = { sheenColorFactor: t.map((c) => 0.02 + 0.15 * c), sheenRoughnessFactor: 0.6 }; ext.KHR_materials_specular = { specularFactor: 0.15 }; }
  if (cls === 'leather') ext.KHR_materials_clearcoat = { clearcoatFactor: 0.35, clearcoatRoughnessFactor: 0.38 };
  if (cls === 'eye') {
    // A tight clearcoat reflection blooms across faces in direct sun.
    const glossy = sp.lod && !sp.face?.softGlint;
    ext.KHR_materials_clearcoat = { clearcoatFactor: glossy ? .7 : .20, clearcoatRoughnessFactor: glossy ? .09 : .23 };
    ext.KHR_materials_ior = { ior: 1.376 };
  }
  if (cls === 'enamel') ext.KHR_materials_specular = { specularFactor: 0.6 };
  if (cls === 'rubber') ext.KHR_materials_specular = { specularFactor: 0.3 };
  return { ext };
}
function materials(glb, sp) {
  const c = Object.fromEntries(Object.entries(sp.colors).map(([k, v]) => [k, Array.isArray(v) ? v : hex(v)]));
  // garment slot -> fabric, explicit per slot (a spec may override with shirtFab, pantsFab, outerFab, hatFab)
  const slot = {
    shirt: FAB_OF[sp.shirtFab ?? 'cloth'], pants: FAB_OF[sp.pantsFab ?? 'denim'], outer: FAB_OF[sp.outerFab ?? 'leather'], hat: FAB_OF[sp.hatFab ?? 'cloth'],
    band: 'cotton', wrap: 'cotton', mask: 'cotton', shoe: 'leather', sole: 'rubber', belt: sp.obi ? 'canvas' : 'leather', glove: 'leather', pad: 'vinyl', harness: 'leather',
    buckle: 'metal', metal: 'metal', helmet: sp.hair === 'hardhat' ? 'plastic' : 'metal', shades: 'plastic',
  };
  const P = (n, fab, o = {}) => { const F = FABRICS[fab], sh = shading(F.cls, o.tint, sp); return [n, glb.pbr(F.cls + '_' + n, TEX, o.set === undefined ? F.set : o.set, { rough: F.rough, normal: F.normal, metal: F.metal ?? 0, ext: sh.ext, extras: sh.extras, ...o })]; };
  const G = (n, tint, o = {}) => P(n, slot[n], { tint, ...o });
  return Object.fromEntries([
    P('skin', 'skin', { tint: c.skin, set: sp.lod ? 'fab_skin' : 'fighter_skin' }),
    P('face', 'skin', { set: 'face_' + sp.name, clamp: true, normal: 1.0 }),
    P('eye_' + sp.name, 'eye', { set: 'eye_' + sp.name, clamp: true, normal: 0.15 }),
    P('nail', 'plastic', { set: null, tint: c.skin.map((x) => x * 0.92 + 0.05), rough: 0.35 }),
    P('cavity', 'cavity', { tint: [0.045, 0.012, 0.014] }),
    P('teeth', 'enamel', { tint: [0.8, 0.76, 0.66] }), P('lash', 'brows', { tint: c.hair.map((x) => x * 0.25), doubleSided: true }), P('brow', 'brows', { tint: (c.brow ?? c.roots ?? c.hair).map((x) => x * 0.75) }),
    G('shirt', c.shirt), G('pants', c.pants), G('outer', c.outer ?? c.accent, { doubleSided: true }),
    G('shoe', c.shoes), G('sole', [0.035, 0.035, 0.035]), G('belt', c.belt || [0.03, 0.025, 0.02]), G('buckle', [0.85, 0.75, 0.45]),
    G('glove', c.glove ?? c.accent),
    // Short coils share the isotropic brow fiber finish. A single strand
    // direction across the crown would concentrate the sunset reflection.
    P('hair', sp.hair === 'highfade' ? 'brows' : 'hair', { tint: c.hair, doubleSided: true }), P('stubble', 'hair', { tint: (c.roots ?? c.hair).map((x, i) => x * 0.35 + c.skin[i] * 0.45) }),
    P('hairCard', 'hairCard', { tint: c.highlights ?? c.hair, doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.32 }),
    G('hat', c.hat ?? c.accent), G('band', c.band ?? c.accent), G('wrap', c.wrap ?? [0.9, 0.88, 0.84], { normal: 0.8 }),
    G('harness', c.harness ?? [0.08, 0.06, 0.05]), G('mask', c.mask ?? c.accent), G('pad', c.pad ?? c.accent),
    G('helmet', c.helmet ?? c.hair), G('metal', c.metal ?? [0.5, 0.52, 0.55]), G('shades', [0.015, 0.015, 0.02]),
    P('trim', 'plastic', { set: null, tint: c.accent, emissive: (c.glow ?? [0, 0, 0]).map((x) => x * 0.6) }),
    P('reflect', 'plastic', { set: 'fab_cloth', tint: [0.7, 0.72, 0.68], rough: 0.5, emissive: [0.22, 0.24, 0.2] }),
    P('glow', 'plastic', { set: null, tint: [0.1, 0.4, 0.5], rough: 0.2, emissive: c.glow ?? [0.2, 1.4, 1.8] }),
  ]);
}

const HEAD_GROUPS = ['face', 'brow', 'lash'];
function emit(sp) {
  const glb = new Glb();
  writeFace(sp);
  const mats = materials(glb, sp);
  const { m: g, world, L } = build(sp);
  const { T, world: bindAt } = skeleton(sp); // after build(): a long coat's skirt bones are placed from its cloth
  // two skinned mesh nodes: Head (the face, brows and lashes, with the expression morph targets) and Body (the rest);
  // a morphed mesh draws on its own and reads every target per vertex, so only the head carries them
  const targets = sp.lod ? null : faceTargets(g, L, HEAD_GROUPS);
  const names = targets ? FACE_TARGETS.filter((n) => HEAD_GROUPS.some((h) => targets[n][h]?.any)) : [];
  const head = [], body = [];
  for (const [gg, mi] of g.prims(mats)) {
    const gname = [...g.groups].find(([, x]) => x === gg)[0];
    if (targets && HEAD_GROUPS.includes(gname)) { gg.targets = names.map((n) => targets[n][gname]); head.push([gg, mi]); } else body.push([gg, mi]);
  }
  const NAMES = bonesOf(sp);
  const jointNodes = NAMES.map((n) => glb.node({ name: n, translation: T[n] }));
  NAMES.forEach((n, i) => { if (PARENT[n] !== -1) (glb.nodes[jointNodes[BI[PARENT[n]]]].children ||= []).push(jointNodes[i]); });
  const ibm = new Float32Array(NAMES.length * 16);
  NAMES.forEach((n, i) => { const w = bindAt[n]; ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16); });
  glb.skins.push({ name: 'Armature', inverseBindMatrices: glb.acc(ibm, 'MAT4', 5126, 0), joints: jointNodes, skeleton: jointNodes[0] });
  const meshNodes = [glb.node({ name: 'Body', mesh: glb.mesh(sp.name + '_body', body), skin: 0 })];
  if (head.length) meshNodes.push(glb.node({ name: 'Face', mesh: glb.mesh(sp.name + '_head', head, null, names), skin: 0 }));
  glb.sceneNodes.push(...meshNodes, jointNodes[0]);
  glb.write(join(OUT, sp.name + '.glb'));
  console.log(sp.name, 'tris', g.tris(), 'targets', names.join(','));
}


// The five fighters. scale, bulk and shoulder are the numbers the hitboxes were tuned with (height, hip width, shoulder
// width); everything else is the look. Silhouette first: a gi with a headband and spiky hair, a broad, muscular grappler
// in trunks and a harness, a lean runner in a cropped jacket with a mohawk, a long coat with a ponytail.
export const SPECS = [
  { name: 'bolt', face: { brow: 1.48, cheek: 1.28, browThick: 1.13, browArch: 0.73, age: 0.38, lips: 0.84, chin: 1.14, eyeSize: 1.04 }, eyes: 0x3a2412, scale: 1.0, bulk: 1.0, shoulder: 1.0, width: 1.08, chest: 1.08, arm: 1.14, leg: 1.04, head: 0.98, hand: 1.18, traps: .22, jaw: 1.05, abs: 1,
    hair: 'spiky', headband: true, wraps: true, stubble: true, top: 'none', outer: true, outerKind: 'gi', outerFab: 'gi', openFront: 0.29, sleeves: 'cut',
    bottom: 'gi', pantsFab: 'gi', obi: true, shoes: 'slipper',
    colors: { skin: 0xc68c62, outer: 0xe8e2d2, pants: 0xe2dccc, shoes: 0x201f30, hair: 0x251916, accent: 0xed3323, band: 0xe33427, belt: 0x1c253a, wrap: 0xe8e4da } },
  { name: 'grit', face: { brow: 1.6, cheek: 1.2, width: 1.06, browThick: .93, browArch: 0.7, age: 0.8, lips: 0.9, chin: 1.25, eyeSize: 1.01, mouthW: 1.1 }, eyes: 0x4a5a6a, scale: 1.06, bulk: 1.38, shoulder: 1.25, width: 1.2, chest: 1.3, hips: 0.9, arm: 1.36, leg: 1.35, head: 1.05, hand: 1.35, jaw: 1.18, neck: 1.27, traps: 0.6, abs: 0.9,
    hair: 'none', goatee: true, stubble: true, scar: true, frown: true, top: 'none', harness: true, belt: true, champ: true, bottom: 'trunks', pantsFab: 'leather', kneepads: true, boots: true,
    bracers: true, wristband: true, gloves: true, fingerless: true,
    colors: { skin: 0xa8714c, pants: 0x2a2c34, shoes: 0x1a1612, hair: 0x2a1a10, accent: 0xe08a10, belt: 0x1e1814, metal: 0xc8a050, glove: 0x302822, pad: 0xd07a10, band: 0xe08a10, harness: 0x2a1e16 } },
  { name: 'vex', face: { brow: 1.1, cheek: 1.37, length: 0.99, browThick: 0.96, lips: 1.06, eyeSize: 1.05 }, eyes: 0x2a1a0e, scale: 0.94, bulk: 0.82, shoulder: 0.9, width: 0.86, chest: 0.98, hips: 0.92, arm: 0.93, leg: 0.92, head: 0.98, hand: 1.07, jaw: 0.9, nose: 0.9, abs: 0.6,
    hair: 'mohawk', mohawk: 1.06, shades: true, top: 'tank', shirtFab: 'knit', outer: true, outerKind: 'crop', outerFab: 'leather', openFront: 0.5, sleeves: 'long',
    bottom: 'joggers', pantsFab: 'cloth', gloves: true, fingerless: true, belt: true, war: 0x20c0e0,
    colors: { skin: 0x9a6a48, shirt: 0x12141a, pants: 0x212539, shoes: 0x1a1c22, hair: 0x35ebff, roots: 0x101014, accent: 0x18c8e8, outer: 0x283553, glove: 0x18181c, band: 0x18c8e8, belt: 0x0e0e10, glow: [0.06, 0.74, 1.25] } },
  { name: 'mara', face: { brow: 0.96, cheek: 1.32, width: 1.04, length: .965, softMouth: true, strandScale: .65, browThick: .46, browArch: 1.12, lips: .94, eyeSize: 1.16, chin: 0.85, mouthW: 0.95, makeup: { shadow: 0x5a4a3a, blush: 0xd07070 } }, scale: 0.97, bulk: 0.88, shoulder: 0.92, width: 0.86, chest: 0.92, bust: 1, hips: 1.08, arm: 0.9, leg: 1.07, head: 0.97, hand: 1.04, jaw: 0.87, nose: 0.92,
    hair: 'ponytail', hairRoot: [0, 0.2, -0.1], hairB: [0, -0.13, -0.06], lip: 0xa03a48, top: 'tank', shirtFab: 'cloth', outer: true, outerKind: 'longcoat', outerFab: 'leather', openFront: 0.42,
    bottom: 'tight', pantsFab: 'leather', boots: true, gloves: true, belt: true, pads: true, padMat: 'metal', epaulette: true,
    colors: { skin: 0xe6b894, shirt: 0xd8b040, pants: 0x1c1e22, shoes: 0x2a1c14, hair: 0x822b19, highlights: 0x95351d, accent: 0xe0b030, outer: 0x116052, glove: 0x2a1c14, belt: 0x241810, metal: 0xd8b860, band: 0xe0b030 }, eyes: 0x2a6a3a },
  { name: 'tempo', scale: .99, bulk: .96, shoulder: 1.01, width: .94, chest: 1.03, arm: .90, leg: .985,
    hips: .93, head: .97, hand: 1.11, foot: 1.14, jaw: 1.03, nose: 1.07, traps: .12,
    face: { brow: 1.15, cheek: 1.36, width: 1.03, browThick: .96, browArch: 1.09, lips: 1.19,
      eyeSize: 1.08, mouthW: 1.07, chin: 1.08, age: .15 },
    eyes: 0x54290e, hair: 'highfade', top: 'tee', shirtFab: 'knit', outer: true, outerKind: 'track',
    outerFab: 'cloth', openFront: .35, sleeves: 'long', bottom: 'joggers', pantsFab: 'cloth',
    colors: { skin: 0x804829, hair: 0x21181a, shirt: 0xfff3d5, outer: 0xf64c27, pants: 0x28244d,
      accent: 0x0ed5b3, band: 0xffca35, wrap: 0xfff5d8, metal: 0xffc245, shoes: 0xfff5db, belt: 0xf44326 } },
];
// The crowd: low detail people (a third of the points) on the same skeleton, posed by the game (stage.c) to watch and cheer.
const C = { lod: 0.4, scale: 1.0, bulk: 1.0, shoulder: 1.0 };
export const CROWD = [
  { ...C, name: 'crowd0', stubble: true, hair: 'beanie', hatFab: 'knit', top: 'hoodie', hood: true, bottom: 'jeans', width: 1.1, colors: { skin: 0xc0906a, shirt: 0x2a3a5a, pants: 0x34384a, shoes: 0x1c1c1c, hair: 0x1a1410, accent: 0x2a2a2a, hat: 0x8a2a1a, band: 0xd8d8d8 } },
  { ...C, name: 'crowd1', face: { softMouth: true, browThick: .55 }, arm: 0.87, scale: 0.96, shoulder: 0.92, bulk: 0.9, hair: 'ponytail', hairRoot: [0, 0.2, -0.1], hairB: [0, -0.13, -0.06], bust: 0.8, hips: 1.06, jaw: 0.75, top: 'tee', outer: true, outerKind: 'jacket', outerFab: 'denim', openFront: 0.4, bottom: 'tight', pantsFab: 'cloth', lip: 0xa04050, colors: { skin: 0xe8c0a0, shirt: 0xe8e0d0, pants: 0x1a1a22, shoes: 0xe0e0e0, hair: 0x3a2010, accent: 0x5070a0, outer: 0x5a7aa8 } },
  { ...C, name: 'crowd2', scale: 1.03, bulk: 1.1, shoulder: 1.08, arm: 0.9, hair: 'capback', top: 'tee', bottom: 'cargo', pantsFab: 'cloth', width: 1.2, colors: { skin: 0x8a5838, shirt: 0xd8b020, pants: 0x55583a, shoes: 0x202020, hair: 0x101010, accent: 0x202020, hat: 0x1a1a1a } },
  { ...C, name: 'crowd3', arm: 0.92, hair: 'crop', top: 'longsleeve', outer: true, outerKind: 'jacket', outerFab: 'leather', openFront: 0.35, bottom: 'jeans', beard: true, colors: { skin: 0xd8a882, shirt: 0x2a2a2a, pants: 0x2c4a80, shoes: 0x3b2618, hair: 0x5a3a20, accent: 0x202020, outer: 0x3a2418 } },
  { ...C, name: 'crowd4', face: { softMouth: true, browThick: .55 }, scale: 0.95, shoulder: 0.9, bulk: 0.92, hair: 'long', hairRoot: [0, 0.08, -0.12], hairB: [0, -0.16, -0.02], bust: 0.9, hips: 1.08, jaw: 0.72, top: 'tank', bottom: 'jeans', lip: 0x902838, colors: { skin: 0x9a6a48, shirt: 0xc02858, pants: 0x202838, shoes: 0x101010, hair: 0x101010, accent: 0xc02858 } },
  { ...C, name: 'crowd5', scale: 1.05, bulk: 1.15, shoulder: 1.1, hair: 'mohawk', mohawk: 0.9, top: 'none', outer: true, outerKind: 'vest', outerFab: 'leather', openFront: 0.55, bottom: 'tight', pantsFab: 'cloth', boots: true, colors: { skin: 0xe0b890, shirt: 0x2a2a30, pants: 0x3a2a4a, shoes: 0x101010, hair: 0xd03060, accent: 0xa0a0b0, outer: 0x18181c } },
  { ...C, name: 'crowd6', face: { softGlint:true, eyeSize:.9, cheek:1.08 }, arm: 0.93, hair: 'crop', top: 'none', outer: true, outerKind: 'gi', outerFab: 'gi', openFront: 0.1, sleeves: 'three', bottom: 'gi', pantsFab: 'gi', obi: true, colors: { skin: 0xd09a70, outer: 0xe8e4d8, pants: 0xe4dfd2, shoes: 0x2a1a14, hair: 0x1a1410, accent: 0x202020, belt: 0x2a5a2a } },
  { ...C, name: 'crowd7', face: { softMouth: true, browThick: .55, softGlint:true, eyeSize:.94, length:.96 }, arm: 0.88, scale: 0.95, shoulder: 0.9, bulk: 0.9, hair: 'ponytail', hairRoot: [0, 0.2, -0.1], hairB: [0, -0.13, -0.06], bust: 0.7, hips: 1.05, jaw: 0.75, top: 'none', outer: true, outerKind: 'gi', outerFab: 'gi', openFront: 0.08, sleeves: 'three', bottom: 'gi', pantsFab: 'gi', obi: true, colors: { skin: 0xf0c8a8, outer: 0xe8e4d8, pants: 0xe4dfd2, shoes: 0x2a1a14, hair: 0x101010, accent: 0x202020, belt: 0x8a5a20 } },
  { ...C, name: 'crowd8', face: { softGlint:true, eyeSize:.83, brow:1.23, age:.82, width:1.06 }, arm: 0.91, scale: 1.02, hair: 'none', beard: true, top: 'none', outer: true, outerKind: 'gi', outerFab: 'gi', openFront: 0.1, sleeves: 'long', bottom: 'gi', pantsFab: 'gi', obi: true, colors: { skin: 0xb07a52, outer: 0x2a2a34, pants: 0x2a2a34, shoes: 0x1a1a14, hair: 0xd0d0d0, accent: 0x202020, belt: 0x101010 } },
];
const only = process.argv.slice(2);
for (const s of [...SPECS, ...CROWD]) if ((!only.length && !s.lod) || only.includes(s.name) || (only.includes('crowd') && s.lod)) emit(s);
