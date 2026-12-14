// Skinning audit for the generated characters: poses every clip on the CPU (linear blend skinning, as the engine does)
// and reports triangles that stretch far beyond their rest size (webbing between limbs: a strip of one leg weighted to the
// other leg reads as "gum" between the legs on wide poses), and vertices weighted to limbs on both sides of the body.
//   node tools/check-skin.mjs [--max 8] [--clips kick,jumpkick,...] [name ...]
// CHECK_SKIN_DIR=<dir> audits another models folder (the control: the models before the leg fix must fail).
// Also check the playable guards, each planted phase of the gait and the punches and kicks. The
// attack clips used to slide the feet by nearly half a metre and sink the soles below the street.
// Exit 1 on stretched triangles, weights crossing limbs, missing contacts or excessive foot drift.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.CHECK_SKIN_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models');
const args = process.argv.slice(2);
let MAX = 8.0, CLIPS = null, VERBOSE = false;
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--max') MAX = +args[++i];
  else if (args[i] === '--clips') CLIPS = args[++i].split(',');
  else if (args[i] === '-v') VERBOSE = true;
  else names.push(args[i]);
}
const ALL = ['rook', 'mika', 'jet', 'dolly', 'thug', 'punk', 'runner', 'knifer', 'bruiser', 'thrower', 'guard', 'foreman', 'matron', 'ringmaster', 'colossus', 'arthur', 'heckler'];

function readGlb(path) {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const acc = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const off = bin.byteOffset + v.byteOffset + (a.byteOffset || 0);
    return new C(bin.buffer.slice(off, off + a.count * n * C.BYTES_PER_ELEMENT));
  };
  return { json, acc };
}
// quaternion and matrix helpers (column-major 4x4)
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
function trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1];
}
function mm(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
function sample(times, vals, n, t) {
  if (t <= times[0]) return Array.from(vals.subarray(0, n));
  for (let i = 1; i < times.length; i++) if (t <= times[i]) {
    const u = (t - times[i - 1]) / (times[i] - times[i - 1]), a = vals.subarray((i - 1) * n, i * n), b = vals.subarray(i * n, (i + 1) * n);
    const o = Array.from(a, (x, k) => x + (b[k] - x) * u);
    if (n === 4) { const l = Math.hypot(...o) || 1; return o.map((x) => x / l); }
    return o;
  }
  return Array.from(vals.subarray(vals.length - n));
}

// Check the exported animation, including interpolation between the keys.
// Account for the model's full-stick speed during each stance phase.
const speed = { rook: 3.5, mika: 3.9, jet: 3.6, dolly: 3 };
const streetSpeed = {
  thug:2, runner:2.6, thrower:2.3, punk:2.4, knifer:2.3, bruiser:1.9, guard:1.8,
  foreman:1.9, matron:2.5, ringmaster:2.6, colossus:2.2, arthur:2.7, heckler:2,
};
const sharedPlants = { hit: 1, hit_gut: 1, hit_hard: 1, grab: 1, knee: 1, throw: 1, idle: 1, idle2: 1, idle3: 1, idle_portrait: 1, punch1: 1, punch2: 1, launcher: 1, backfist: 1, kick: 1, stomp: 1, dashkick: 1, land: 1, jumpkick: 1, sidestep: .30, shuffle: .62, walk: .54, run: .36 };
let bad = 0;
for (const name of names.length ? names : ALL) {
  const { json, acc } = readGlb(join(DIR, name + '.glb'));
  const skin = json.skins[0], joints = skin.joints, ibm = acc(skin.inverseBindMatrices);
  const parent = new Map();
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => parent.set(c, i)));
  const jname = joints.map((j) => json.nodes[j].name);
  const side = jname.map((n) => (/(Arm|Deltoid|Elbow|Leg|Foot|Patella|Hand|Fing|Thumb|Coat)L/.test(n) || /L\d?$/.test(n) && /Fing|Thumb/.test(n) ? 'L' : /(Arm|Deltoid|Elbow|Leg|Foot|Patella|Hand|Fing|Thumb|Coat)R/.test(n) ? 'R' : ''));
  const limb = jname.map((n) => (/Leg|Foot|Patella/.test(n) ? 'leg' : /Arm|Deltoid|Elbow|Hand|Fing|Thumb/.test(n) ? 'arm' : ''));
  // geometry
  const prims = [];
  for (const node of json.nodes) if (node.mesh != null && node.skin != null) for (const p of json.meshes[node.mesh].primitives)
    prims.push({ mat: json.materials[p.material].name, P: acc(p.attributes.POSITION), J: acc(p.attributes.JOINTS_0), W: acc(p.attributes.WEIGHTS_0), I: acc(p.indices) });
  if (speed[name]) for (const eye of ['EyeL','EyeR']) {
    const id = jname.indexOf(eye);
    if (id < 0 || !prims.some(p => p.J.some((j,i) => j === id && p.W[i] === 1)))
      throw new Error(name+' has no weighted '+eye);
    for (const clip of json.animations) {
      if (clip.name === 'idle_portrait') continue;
      const c = clip.channels.find(c => c.target.node === joints[id] && c.target.path === 'rotation');
      const q = c && acc(clip.samplers[c.sampler].output);
      if (!q || q.some((v,i) => (clip.name !== 'idle2' || i<4 || i>=q.length-4) && v !== (i%4 === 3 ? 1 : 0)))
        throw new Error(name+' keeps portrait gaze in '+clip.name);
    }
  }
  // Find the end of each exported thumb in its local bind space.
  const thumbs = {};
  if (speed[name]) for (const sd of ['L','R']) {
    // The last joint must bend all four fingertip pads. Check the
    // exported mesh in units of the middle segment's length.
    const end = jname.indexOf('Fing'+sd+'3');
    if (end < 0 || parent.get(joints[end]) !== joints[jname.indexOf('Fing'+sd+'2')])
      throw new Error(name+' missing fingertip hinge '+sd);
    const length = -json.nodes[joints[end]].translation[1];
    // Probe the centres of the pads, away from the adjacent digit.
    // The little finger ends closer to the hinge than its neighbours.
    const pads = [[1.40,.86],[.49,.98],[-.42,.92],[-1.25,.57]];
    const digits = new Set();
    for (const p of prims) for (let i=0; i<p.P.length/3; i++) {
      if (p.J[4*i] !== end || p.W[4*i] !== 1) continue;
      const y = p.P[i*3+1]+ibm[end*16+13], z = p.P[i*3+2]+ibm[end*16+14];
      for (const [centre,reach] of pads)
        if (y < -reach*length && Math.abs(z/length-centre) < .12) digits.add(centre);
    }
    if (digits.size !== pads.length) throw new Error(name+' unweighted fingertips '+sd);
    const id = jname.indexOf('Thumb'+sd), a = ibm.subarray(id*16,id*16+16);
    let far = 0;
    for (const p of prims) for (let i=0; i<p.P.length/3; i++) {
      if (p.J[4*i] !== id || p.W[4*i] !== 1) continue;
      const [x,y,z] = p.P.subarray(i*3,i*3+3);
      const tip = [0,1,2].map(j=>a[j]*x+a[j+4]*y+a[j+8]*z+a[j+12]);
      const d = Math.hypot(...tip);
      if (d > far) { thumbs[sd] = tip; far = d; }
    }
  }
  // Check the exported tread as well as the animation's two ground probes.
  // Sole vertices are rigid, so transform them to ankle space just once.
  const pace = speed[name] ?? streetSpeed[name];
  const treads = !pace ? [] : ['FootL','FootR'].map(bone => {
    const id = jname.indexOf(bone), a = ibm.subarray(id*16,id*16+16), points = [];
    for (const p of prims) if (p.mat === 'cloth_sole') {
      for (let i=0; i<p.P.length/3; i++) if (p.J[4*i] === id && p.W[4*i] === 1) {
        const [x,y,z] = p.P.subarray(i*3,i*3+3);
        points.push([0,1,2].map(j => a[j]*x+a[j+4]*y+a[j+8]*z+a[j+12]));
      }
    }
    return points;
  });
  let treadError = 0;
  // vertices weighted to the same limb on both sides
  let cross = 0; const crossMats = new Map();
  for (const p of prims) for (let v = 0; v < p.P.length / 3; v++) {
    const s = { L: { leg: 0, arm: 0 }, R: { leg: 0, arm: 0 } };
    for (let k = 0; k < 4; k++) { const j = p.J[v * 4 + k], w = p.W[v * 4 + k]; if (side[j] && limb[j]) s[side[j]][limb[j]] += w; }
    if ((s.L.leg > 0.02 && s.R.leg > 0.02) || (s.L.arm > 0.02 && s.R.arm > 0.02)) { cross++; crossMats.set(p.mat, (crossMats.get(p.mat) || 0) + 1); }
  }
  // Measure the outside of each elbow independently of its skin weights.
  // A straight arm can hide substantial collapse in a high guard.
  const elbows = speed[name] ? ['L','R'].map(side => {
    const joint = jname.indexOf('LowerArm'+side);
    const x = -ibm[joint*16+12], y = -ibm[joint*16+13];
    const points = [];
    for (const p of prims) if (p.mat==='skin_skin') {
      for (let i=0;i<p.P.length;i+=3) {
        const dx=p.P[i]-x, dy=p.P[i+1]-y, z=p.P[i+2];
        if (Math.abs(dx)<.024 && Math.abs(dy)<.013 && z<-.023 && z>-.09)
          points.push({i,r:Math.hypot(dx,dy,z)});
      }
    }
    if (!points.length) throw new Error(name+' missing elbow probes '+side);
    const upper = joints[jname.indexOf('UpperArm'+side)];
    const shoulder = joints[jname.indexOf('Deltoid'+side)];
    // Track the leading surface in upper-arm space. The helper and
    // arm pivots can coincide even while the deltoid folds inward.
    const candidates = [], id = jname.indexOf('UpperArm'+side);
    const surface = name==='rook' ? 'cloth_shirt' : 'skin_skin';
    const ax = -ibm[id*16+12], ay = -ibm[id*16+13];
    for (const p of prims) if (p.mat===surface) {
      for (let i=0;i<p.P.length;i+=3) {
        const depth=p.P[i+2], down=ay-p.P[i+1];
        if (Math.abs(p.P[i]-ax)<.022 && down>.01 && down<.065 && depth>.05)
          candidates.push({i,depth,mesh:p});
      }
    }
    // Exclude the ribcage behind the armhole on broad torsos.
    const peak = Math.max(...candidates.map(p=>p.depth));
    const cap = candidates.filter(p=>p.depth >= .87*peak);
    if (cap.length<3) throw new Error(name+' missing shoulder samples '+side);
    return {joint,points,upper,shoulder,side,cap,surface};
  }) : [];
  let elbowRadius = 1, shoulderGap = 0, frontDepth = 1;
  // Sample the exported trousers independently of their weights. On a
  // deep bend, the kneecap should stay out in front of the hinge. The
  // middle third of the thigh should follow the femur, even in a kick.
  const legs = speed[name] ? ['L','R'].map(side => {
    const thigh = jname.indexOf('UpperLeg'+side), shin = jname.indexOf('LowerLeg'+side);
    const hipY = -ibm[16*thigh+13], kneeY = -ibm[16*shin+13], x = -ibm[16*shin+12];
    const cap = [], shaft = [];
    for (const p of prims) if (p.mat.endsWith('_pants')) {
      for (let i=0; i<p.P.length; i+=3) {
        const [px,y,z] = p.P.subarray(i,i+3);
        if (px*x<=0) continue;
        const t = (hipY-y)/(hipY-kneeY);
        // Probe the outer seam. Dolly's tied sleeves use the same fabric.
        if (t>1/3 && t<2/3 && Math.abs(px)>Math.abs(x) && Math.abs(z)<.025)
          shaft.push({p,i});
        if (Math.abs(y-kneeY)<.014 && Math.abs(px-x)<.025 && z>.045)
          cap.push({p,i,r:Math.hypot(px-x,y-kneeY,z)});
      }
    }
    if (!cap.length || !shaft.length) throw new Error(name+' missing leg probes '+side);
    return {thigh,shin,cap,shaft};
  }) : [];
  const kicks = ['kick','dashkick','jumpkick'];
  let retention = 1, bendError = 0;
  // stretch over every clip
  const rest = json.nodes.map((n) => ({ t: n.translation, r: n.rotation, s: n.scale }));
  const plant = streetSpeed[name] ? {idle:1, idle2:1, idle3:1, idle_boxer:1, walk:.54, run:.36, sidestep:.30, shuffle:.62} : name === 'dolly' ? { ...sharedPlants, hammer: 1, headbutt: 1, lariat: 1 } : { ...sharedPlants, spin: 1, finisher: 1 };
  const contacts = new Set();
  let drift = 0, gap = 0;
  const badStrides = new Set();
  const badStrikes = new Set();
  let worst = { r: 0 }; const hot = new Map();
  for (const an of json.animations) {
    if (CLIPS && !CLIPS.includes(an.name)) continue;
    const chans = an.channels.map((c) => ({ node: c.target.node, path: c.target.path, T: acc(an.samplers[c.sampler].input), V: acc(an.samplers[c.sampler].output) }));
    const len = Math.max(...chans.map((c) => c.T[c.T.length - 1]));
    const check = pace && plant[an.name];
    const points = [[], []];
    const kickArc = [], headArc = [], guard = [];
    // Keep the original 12 stretch samples. Add 84 poses for foot placement.
    const steps = check ? 96 : 12;
    for (let f = 0; f <= steps; f++) {
      const t = (f / steps) * len;
      const loc = rest.map((r) => ({ t: r.t, r: r.r, s: r.s }));
      for (const c of chans) {
        const v = sample(c.T, c.V, c.path === 'rotation' ? 4 : 3, t);
        if (c.path === 'rotation') loc[c.node] = { ...loc[c.node], r: v }; else loc[c.node] = { ...loc[c.node], t: v };
      }
      const world = new Map();
      const W = (i) => { if (world.has(i)) return world.get(i); const l = trs(loc[i].t, loc[i].r, loc[i].s); const m = parent.has(i) ? mm(W(parent.get(i)), l) : l; world.set(i, m); return m; };
      // The upper arm slides with the scapula, including on a straight
      // punch. A stationary helper would pull the shoulder apart.
      for (const {upper,shoulder} of elbows) {
        if (shoulder===undefined) { shoulderGap=Infinity; continue; }
        const a = W(upper), b = W(shoulder);
        shoulderGap = Math.max(shoulderGap,Math.hypot(a[12]-b[12],a[13]-b[13],a[14]-b[14]));
      }
      if (check) {
        contacts.add(an.name);
        const tick = t*60;
        const joint = id => W(joints[jname.indexOf(id)]);
        if (speed[name] && an.name==='idle2') {
          const head=joint('Head'), left=joint('HandL'), right=joint('HandR');
          guard.push([head[12],left[14],left[13]-joint('UpperArmL')[13],right[14],left[12]-right[12]]);
        }
        // In a closed guard the thumb crosses the middle and index
        // fingers. Measure in the hand frame, in units of thumb length.
        // Dolly's clinch and Jet's measuring hand are open between strikes.
        if (speed[name] && (an.name.startsWith('idle') || an.name==='punch1' || an.name==='punch2')) for (const sd of ['L','R']) {
          const thumb = joint('Thumb'+sd), knuckle = joint('Fing'+sd+'2');
          const [x,y,z] = thumbs[sd];
          const delta = [0,1,2].map(j=>thumb[j]*x+thumb[j+4]*y+thumb[j+8]*z+thumb[j+12]-knuckle[j+12]);
          const wrist = joint('Hand'+sd);
          const [across,along,forward] = [0,4,8].map(k =>
            delta.reduce((sum,v,j)=>sum+v*wrist[k+j],0) /
            (Math.hypot(x,y,z)*Math.hypot(...wrist.slice(k,k+3))));
          const outside = sd==='L' ? -across : across;
          const open = an.name.startsWith('idle') && (name==='dolly' || (name==='jet' && sd==='L'));
          const end = loc[joints[jname.indexOf('Fing'+sd+'3')]].r;
          const curl = (sd==='L' ? -1 : 1)*2*Math.atan2(end[2],end[3]);
          if (!(open ? curl >= 0 && curl < .53 : curl > .65 && curl < 1.15))
            throw new Error(name+' fingertip curl '+sd+' in '+an.name+' at '+t+'s: '+curl);
          if (open) {
            if (!(forward >= .45)) throw new Error(name+' lost the open hand in '+an.name+' at '+t+'s');
            continue;
          }
          // Keep the tip on the wrist side of the middle joints.
          if (!(outside > .16 && outside < .49 && along >= 0 && along < .18 &&
                forward > -.04 && forward < .29))
            throw new Error(name+' thumb '+sd+' outside guard in '+an.name+' at '+t+'s');
        }
        // At each foot plant, the opposite elbow leads. A run also
        // takes the trailing elbow behind the pelvis and turns the chest.
        if ((an.name === 'run' || an.name === 'walk') && (f === 0 || f === steps/2)) {
          const plantSide = f === 0 ? 'L' : 'R';
          const other = f === 0 ? 'R' : 'L';
          const z = (bone, side) => joint(bone + side)[14] - joint('Hips')[14];
          const rear = z('LowerArm', plantSide);
          // The guard keeps both arms occupied. Check the counter-rotation
          // at the shoulders and the fixed forward stagger of the elbows.
          if (name === 'guard') {
            if (z('UpperArm',other) <= z('UpperArm',plantSide) ||
                z('LowerArm','L')-z('LowerArm','R')<.08)
              badStrides.add(an.name + '/' + plantSide);
          } else if (z('LowerArm', other) - rear < .08 ||
              (an.name === 'run' && (rear > -.06 || z('Hand', other) < .20 ||
               z('UpperArm', other) <= z('UpperArm', plantSide)))) {
            badStrides.add(an.name + '/' + plantSide);
          }
        }
        const guarded = speed[name] && an.name === 'idle2' && t >= .2 && t <= 1.53;
        if (guarded || (an.name === 'idle_portrait' && t >= .64 && t <= 3.17)) {
          // Aim along the exported eyeball's local +Z. Convert the camera
          // from pick_update into the unrotated rig's coordinate system.
          const scale = {rook:1.08, mika:.98, jet:1, dolly:1.15}[name];
          const s = Math.sin(.78), c = Math.cos(.78);
          const lens = guarded ? [0,1.54,1.85] : [.57*c-2.12*s, 1.45, .57*s+2.12*c];
          for (const side of ['EyeL','EyeR']) {
            const eye = joint(side);
            const to = lens.map((x,i) => scale*x-eye[12+i]);
            const forward = eye.slice(8,11);
            const cos = forward.reduce((p,x,i) => p+x*to[i],0)/(Math.hypot(...to)*Math.hypot(...forward));
            if (!(cos > Math.cos(.01))) throw new Error(name+' '+side+' missed the '+an.name+' gaze target at '+t+'s by '+Math.acos(cos));
          }
        }
        // Opposite trajectories through the same 20–28 tick contact window.
        if (an.name === 'finisher' && tick >= 20 && tick <= 28) {
          const fist = joint('HandR');
          if (fist[14] < .35 || (tick >= 24 && fist[13] < joint('Head')[13])) badStrikes.add(an.name);
        }
        if (an.name === 'hammer' && tick >= 20 && tick <= 28) {
          for (const fist of [joint('HandL'), joint('HandR')])
            if (fist[14] < .80 || fist[13] > joint('Head')[13]) badStrikes.add(an.name);
        }
        if (an.name === 'backfist' && tick >= 6 && tick <= 11 && joint('HandL')[14] < .65)
          badStrikes.add(an.name);
        for (let k = 0; k < 2; k++) {
          const phase = check === 1 ? 0 : (f / steps + k * .5) % 1;
          if (phase > check) continue;
          const m = W(joints[jname.indexOf(k ? 'FootR' : 'FootL')]);
          const sole = Math.min(m[13] - .044*m[5] - .086*m[9], m[13] - .044*m[5] + .195*m[9]);
          // During toe-off the shoe rolls away. Compare geometry with the
          // street only while a probe still reports planted contact.
          if (Math.abs(sole) < .001) {
            let bottom = Infinity;
            for (const [x,y,z] of treads[k])
              bottom = Math.min(bottom,m[13]+m[1]*x+m[5]*y+m[9]*z);
            treadError = Math.max(treadError,Math.abs(bottom));
          }
          // Check strike height through the active frames from sim.c.
          // Only the support leg plants, and a dash has a flight phase.
          // Both soles settle on frame four and hold through compression.
          if (an.name === 'headbutt' && !k && tick>=14 && tick<=23)
            headArc.push(joint('Head')[13]);
          if (an.name === 'lariat') {
            // Measure each boot plant separately in street coordinates.
            // Root motion ends on tick 32, then the rear foot gathers.
            if (sole < -.006) badStrikes.add(an.name);
            const step = Math.min(5,Math.floor(tick/8));
            if (step<5 && step%2!==k) {
              if (Math.abs(tick%8-4)<.5 && sole<.08) badStrikes.add(an.name);
              continue;
            }
            const mark = step===5 && !k ? 4 : step;
            (points[mark] ??= []).push([m[12],m[14]+Math.min(tick,32)*3.4/60]);
            gap = Math.max(gap,Math.abs(sole));
            continue;
          }
          if (an.name === 'knee' && k===1) {
            if (tick>=9 && tick<=13) {
              const knee = joint('LowerLegR');
              if (knee[13]<.88 || knee[14]<.39) badStrikes.add(an.name);
            }
            gap = Math.max(gap,-sole);
            if (tick>0 && tick<26) continue;
          }
          if (an.name === 'land' && tick < 4) continue;
          if (an.name === 'punch1' || an.name === 'punch2' || an.name === 'backfist') {
            const last = an.name === 'punch1' ? 13 : an.name === 'backfist' ? 11 : 15;
            const rate = an.name === 'backfist' ? .025 : .05;
            const travel = rate*Math.min(tick,last);
            if (sole < -.006) badStrikes.add(an.name);
            const contact = (last+1)/2;
            if (tick > (k ? contact : 0) && tick < (k ? last : contact)) continue;
            points[k].push([m[12],m[14]+travel-(tick > (k ? contact : 0) ? rate*last : 0)]);
            gap = Math.max(gap,Math.abs(sole));
            continue;
          }
          if (an.name === 'launcher') {
            if (k) {
              if (tick>=12 && tick<=20 && (m[14]<.64 || sole<.72 || (tick>=18 && sole<1.11))) badStrikes.add(an.name);
              continue;
            }
            if (tick>29 && tick<37) continue;
            points[0].push([m[12],m[14]+(tick>29 ? 0 : Math.min(tick,19)/60)]);
            gap = Math.max(gap,Math.abs(sole));
            continue;
          }
          if (an.name === 'spin') {
            // Dolly uses a separate running lariat. The other three
            // turn on the front toe while the rear shoe clears the road.
            if (tick < 9 || tick > 33) continue;
            if (k) {
              if (tick >= 13 && tick <= 25 && sole < .12) badStrikes.add(an.name);
              continue;
            }
            points[0].push([m[12]-.044*m[4]+.195*m[8],m[14]-.044*m[6]+.195*m[10]]);
            gap = Math.max(gap, Math.abs(sole));
            continue;
          }
          if (an.name === 'jumpkick') {
            if (tick >= 4 && k && (sole < .60 || m[14] < .74)) badStrikes.add(an.name);
            continue;
          }
          if (an.name === 'stomp' || an.name === 'kick' || an.name === 'dashkick') {
            const dash = an.name === 'dashkick', stomp = an.name === 'stomp';
            if (k) {
              const active = stomp ? tick >= 10 && tick <= 16 : dash ? tick >= 5 && tick <= 18 : tick >= 14 && tick <= 23;
              if (active && (dash || (!stomp && name !== 'dolly')))
                kickArc.push({tick, y:m[13], z:m[14]});
              if (active && (stomp ? sole < .10 || sole > .29 || m[14] < .50 : sole < .65 || m[14] < .80))
                badStrikes.add(an.name);
              continue;
            }
            if (dash) {
              if (tick > 3 && tick < 19) continue;
              // Compare the landing separately from the moving takeoff.
              points[tick > 3 ? 1 : 0].push([m[12], m[14] + (tick > 3 ? 0 : .075*tick)]);
              gap = Math.max(gap, Math.abs(sole));
              continue;
            }
          }
          gap = Math.max(gap, Math.abs(sole));
          if (check === 1) {
            points[k].push([m[12], m[14]]);
          } else {
            // Track the material point touching the street. Refer both
            // pivots to the flat shoe origin so heel and toe agree even
            // though they are 281 mm apart. m carries the rig scale.
            const pivot = m[9] < 0 ? .195 : -.086;
            const yaw = k ? -.072 : .072;
            const scale = Math.hypot(m[0],m[1],m[2]);
            const travel = phase*len*pace, sideways = an.name === 'sidestep';
            points[k].push([m[12] - .044*m[4] + pivot*(m[8] - scale*Math.sin(yaw)) + (sideways ? travel : 0),
              m[14] - .044*m[6] + pivot*(m[10] - scale*Math.cos(yaw)) + (sideways ? 0 : travel)]);
          }
        }
        if (f % 8) continue;
      }
      const skinM = joints.map((j, k) => mm(W(j), Array.from(ibm.subarray(k * 16, k * 16 + 16))));
      for (const p of prims) {
        const nv = p.P.length / 3, Q = new Float32Array(nv * 3);
        for (let v = 0; v < nv; v++) {
          const x = p.P[v * 3], y = p.P[v * 3 + 1], z = p.P[v * 3 + 2];
          let ox = 0, oy = 0, oz = 0;
          for (let k = 0; k < 4; k++) {
            const w = p.W[v * 4 + k]; if (!w) continue; const M = skinM[p.J[v * 4 + k]];
            ox += w * (M[0] * x + M[4] * y + M[8] * z + M[12]); oy += w * (M[1] * x + M[5] * y + M[9] * z + M[13]); oz += w * (M[2] * x + M[6] * y + M[10] * z + M[14]);
          }
          Q[v * 3] = ox; Q[v * 3 + 1] = oy; Q[v * 3 + 2] = oz;
        }
        for (const {joint,points,upper,cap,side,surface} of elbows) {
          if (p.mat===surface && an.name===(side==='R'?'punch1':'punch2')) {
            const m = W(upper), scale2 = m[8]**2+m[9]**2+m[10]**2;
            for (const {i,depth,mesh} of cap) if (p===mesh) {
              const z = (Q[i]-m[12])*m[8]+(Q[i+1]-m[13])*m[9]+(Q[i+2]-m[14])*m[10];
              frontDepth = Math.min(frontDepth,z/(scale2*depth));
            }
          }
          if (p.mat!=='skin_skin') continue;
          const arm = W(joints[joint]), scale = Math.hypot(arm[0],arm[1],arm[2]);
          for (const {i,r} of points) {
            const dist = Math.hypot(Q[i]-arm[12],Q[i+1]-arm[13],Q[i+2]-arm[14]);
            elbowRadius = Math.min(elbowRadius,dist/(scale*r));
          }
        }
        if (p.mat.endsWith('_pants') && kicks.includes(an.name)) {
          for (const leg of legs) {
            const knee = W(joints[leg.shin]), m = skinM[leg.thigh];
            const scale = Math.hypot(m[0],m[1],m[2]);
            for (const {p:mesh,i,r} of leg.cap) if (mesh===p) {
              const dist = Math.hypot(Q[i]-knee[12],Q[i+1]-knee[13],Q[i+2]-knee[14]);
              retention = Math.min(retention,dist/(scale*r));
            }
            for (const {p:mesh,i} of leg.shaft) if (mesh===p) {
              const error = k => Q[i+k]-(m[k]*p.P[i]+m[k+4]*p.P[i+1]+m[k+8]*p.P[i+2]+m[k+12]);
              bendError = Math.max(bendError,Math.hypot(error(0),error(1),error(2)));
            }
          }
        }
        const d = (A, a, b) => Math.hypot(A[a * 3] - A[b * 3], A[a * 3 + 1] - A[b * 3 + 1], A[a * 3 + 2] - A[b * 3 + 2]);
        for (let i = 0; i < p.I.length; i += 3) {
          const tri = [p.I[i], p.I[i + 1], p.I[i + 2]];
          for (let e = 0; e < 3; e++) {
            const a = tri[e], b = tri[(e + 1) % 3], r0 = d(p.P, a, b);
            if (r0 < 0.004) continue; // degenerate pole rings
            if (p.mat.endsWith("_mouth")) continue; // the mouth interior stretches open with the jaw by design
            const r = d(Q, a, b) / r0;
            if (d(Q, a, b) - r0 > 0.03 && r > worst.r) worst = { r, clip: an.name, t: +(t.toFixed(2)), mat: p.mat, y: +p.P[a * 3 + 1].toFixed(3), x: +p.P[a * 3].toFixed(3) };
            if (r > MAX && d(Q, a, b) - r0 > 0.03) { const k = p.mat + ' ' + an.name; hot.set(k, Math.max(hot.get(k) || 0, r)); }
          }
        }
      }
    }
    if (check && (an.name === 'dashkick' || (an.name === 'kick' && name !== 'dolly'))) {
      // An extended leg can pass the reach test while frozen for the entire hit.
      const heights = kickArc.map(p => p.y);
      const stuck = kickArc.some(p => {
        const q = kickArc.find(next => next.tick >= p.tick + 3);
        return q && Math.hypot(q.y-p.y, q.z-p.z) < .005;
      });
      if (!heights.length || stuck || Math.max(...heights) - Math.min(...heights) < .06)
        badStrikes.add(an.name+' follow-through');
    }
    if (guard.length) {
      // Compare two beats with the starting guard in world metres.
      const [start,half,between,second,end]=[0,.25,.375,.5,1].map(u=>guard[Math.round(u*steps)]);
      if (start.some((x,i)=>Math.abs(x-end[i])>.001)) throw new Error(name+' guard loop jumps');
      const gesture={
        rook:half[3]-start[3]>.10 && half[1]-start[1]>.07,
        mika:half[0]-start[0]>.05 && start[0]-second[0]>.09,
        jet:Math.min(half[1],second[1])-between[1]>.045 && Math.min(half[2],second[2])>-.045,
        dolly:half[4]-start[4]>.12 && half[4]-second[4]>.06,
      };
      if (!gesture[name]) throw new Error(name+' missing guard gesture');
    }
    if (check && an.name==='headbutt' && !(headArc[0]-Math.min(...headArc)>.04))
      badStrikes.add('headbutt follow-through');
    if (check) for (const foot of points) {
      for (const [x,z] of foot) for (const [x0,z0] of foot)
        drift = Math.max(drift, Math.hypot(x-x0, z-z0));
    }
  }
  const missing = pace ? Object.keys(plant).filter(clip => (!CLIPS || CLIPS.includes(clip)) && !contacts.has(clip)) : [];
  if (badStrikes.size) console.log(name, "failed strike checks", [...badStrikes]);
  if (badStrides.size) console.log(name, "missing arm swing at foot plant", [...badStrides]);
  if (contacts.size) console.log(name,'tread error', (1000*treadError).toFixed(2), 'mm');
  if (legs.length && kicks.some(c=>contacts.has(c)))
    console.log(name, 'knee radius retained', (100*retention).toFixed(1)+'%, thigh drift', (1000*bendError).toFixed(1), 'mm');
  // Leave room for cloth motion up to 5 mm and 10% compression over the kneecap.
  const legFit = retention >= .90 && bendError <= .005;
  if (elbows.length) console.log(name,'elbow radius retained',(100*elbowRadius).toFixed(1)+'%, shoulder pivot gap',(1000*shoulderGap).toFixed(2),'mm');
  if (elbows.length && (!CLIPS || CLIPS.some(c=>c==='punch1'||c==='punch2')))
    console.log(name,'minimum forward shoulder depth during punches',(100*frontDepth).toFixed(1)+'%');
  const fail = !(frontDepth >= .85 && elbowRadius >= .90 && shoulderGap < .0001) || !legFit || !Number.isFinite(treadError) || treadError > .002 || badStrides.size > 0 || badStrikes.size > 0 || hot.size > 0 || cross > 0 || missing.length > 0 || drift > .006 || gap > .006;
  if (contacts.size) console.log(name, 'plant drift', (1000*drift).toFixed(1), 'mm, sole error', (1000*gap).toFixed(1), 'mm');
  if (missing.length) console.log('missing clips', missing);
  if (fail) bad++;
  console.log(`${fail ? 'FAIL' : 'ok  '} ${name.padEnd(10)} worst stretch ${worst.r.toFixed(2)} (${worst.mat} ${worst.clip} t=${worst.t} at x=${worst.x} y=${worst.y}); cross-side vertices ${cross}${crossMats.size ? ' ' + JSON.stringify(Object.fromEntries(crossMats)) : ''}`);
  if (VERBOSE || fail) for (const [k, r] of [...hot].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`       ${k}: ${r.toFixed(2)}`);
}
process.exit(bad ? 1 : 0);
