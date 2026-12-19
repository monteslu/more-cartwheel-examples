// Generates the stage scenery (street, kerb, pavement, buildings with lit windows, lamp posts, per stage set dressing)
// and the breakable props as textured glb files with full PBR materials into assets/models/. Run after make-textures:
//   node tools/make-world.mjs
// Every model here is made by our own code. The textures it points at are written by make-textures.mjs.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Glb } from './gltf-writer.mjs';
import { Mesher } from './mesher.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEX = join(ROOT, 'assets', 'textures'), OUT = join(ROOT, 'assets', 'models');
const hf = (i, salt) => { let h = (Math.imul(i, 2654435761) ^ Math.imul(salt, 40503)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h & 0xffff) / 65535; };

/** material table: name -> glb material, built lazily per file */
class Mats {
  constructor(glb) { this.glb = glb; this.idx = {}; }
  get(name) {
    if (this.idx[name] !== undefined) return this.idx[name];
    const d = DEFS[name];
    if (!d) throw new Error('no material ' + name);
    const id = this.glb.pbr(name, TEX, d.set, d);
    if (d.decal) this.glb.materials[id].pbrMetallicRoughness.baseColorTexture =
      { index: this.glb.tex(join(TEX, d.decal)) };
    return (this.idx[name] = id);
  }
}
const lit = (c, e) => [c[0] * e, c[1] * e, c[2] * e];
const DEFS = {
  contact: { set: null, alphaMode: 'BLEND', decal: 'decal_blob.png' },
  ground_alley: { set: 'ground_alley' }, ground_docks: { set: 'ground_docks' }, ground_arcade: { set: 'ground_arcade' }, ground_roof: { set: 'ground_roof' },
  pave_alley: { set: 'pave_alley' }, pave_docks: { set: 'pave_docks' }, pave_arcade: { set: 'pave_arcade' }, pave_roof: { set: 'pave_roof' },
  facade_alley: { set: 'facade_tenement', emissive: [1.15, 1.15, 1.15] }, facade_docks: { set: 'facade_docks', emissive: [1.1, 1.1, 1.1] },
  facade_arcade: { set: 'facade_arcade', emissive: [1.5, 1.5, 1.5] }, facade_factory: { set: 'facade_factory', emissive: [1.3, 1.3, 1.3] },
  facade_far: { set: 'facade_alley', emissive: [0.9, 0.9, 0.9], tint: [0.55, 0.55, 0.65] },
  brick: { set: 'wall_brick' }, brick_dark: { set: 'wall_brick_dark' }, plaster: { set: 'wall_plaster', tint: [0.8, 0.78, 0.72] },
  metal: { set: 'wall_metal' }, metal_red: { set: 'wall_metal_red' }, metal_green: { set: 'wall_metal_green' }, plate: { set: 'wall_plate' },
  steel: { set: 'paint_metal', tint: [0.32, 0.33, 0.36], rough: 0.7 }, steel_dark: { set: 'paint_metal', tint: [0.12, 0.12, 0.14] },
  steel_yellow: { set: 'paint_metal', tint: [0.8, 0.6, 0.08] }, steel_red: { set: 'paint_metal', tint: [0.6, 0.12, 0.08] },
  steel_blue: { set: 'paint_metal', tint: [0.14, 0.26, 0.55] }, steel_green: { set: 'paint_metal', tint: [0.14, 0.4, 0.26] },
  wood: { set: 'wood' }, wood_grey: { set: 'wood_grey' }, wood_dark: { set: 'wood', tint: [0.55, 0.5, 0.48] },
  plastic: { set: 'fab_leather', tint: [0.1, 0.12, 0.13], metal: 0.0 },
  bulb: { set: null, emissive: [7, 6, 4] },
  neon_pink: { set: null, emissive: [4, 0.6, 2.2] }, neon_cyan: { set: null, emissive: [0.5, 3, 4] }, neon_amber: { set: null, emissive: [4, 2.4, 0.5] },
  neon_violet: { set: null, emissive: [1.8, 0.6, 4] },
  bark: { set: 'wood_grey', tint: [.29,.19,.135], rough: 1, metal: 0 },
  russet: { set: null, tint: [.19,.035,.009], rough: .94 },
  ginkgo: { set: null, tint: [.84,.39,.046], rough: .91 },
  ochre: { set: null, tint: [.46,.115,.017], rough: .95 },
  packing: { set: null, tint: [.28,.151,.064], rough: .95 },
  slate: { set: null, tint: [.024,.034,.052], rough: .95 },
  plum: { set: null, tint: [.104,.049,.165], rough: .39, metal: .3 },
  lagoon: { set: null, tint: [.02,.1,.14], emissive: [.04,.74,1.17] },
  sherbet: { set: null, tint: [.14,.03,.07], emissive: [1.37,.057,.343] },
  iron: { set: null, tint: [.145,.157,.16], rough: .59, metal: .55 },
  brass: { set: null, tint: [.88,.43,.041], rough: .64, metal: .35 },
  tube: { set: null, tint: [.27,.25,.18], emissive: [1.35,1.08,.64] },
  oxide: { set: null, tint: [.38,.087,.022], rough: .62 },
  sodium: { set: null, tint: [.21,.075,.03], emissive: [2.7,.53,.082] },
  rice_paper: { set: null, tint: [.21,.075,.03], emissive: [.95,.33,.065] },
  glow_orange: { set: null, emissive: [3.5, 1.2, 0.3] },
  screen: { set: null, emissive: [0.6, 1.6, 2.4] },
  // pickups and weapons (small: plain PBR factors, no texture sets)
  gold: { set: null, tint: [1.0, 0.71, 0.29], rough: 0.3, metal: 1, emissive: [0.16, 0.1, 0.02] },
  gold_dark: { set: null, tint: [0.72, 0.48, 0.16], rough: 0.45, metal: 1 },
  apple: { set: null, tint: [0.55, 0.05, 0.04], rough: 0.38 }, leaf: { set: null, tint: [0.12, 0.3, 0.06], rough: 0.7 },
  glass_green: { set: null, tint: [0.05, 0.2, 0.08], rough: 0.06 }, label: { set: null, tint: [0.75, 0.68, 0.5], rough: 0.85 },
  blade: { set: 'paint_metal', tint: [0.9, 0.91, 0.94], rough: 0.2, metal: 1 }, tape: { set: null, tint: [0.06, 0.06, 0.07], rough: 0.85 },
  pipe: { set: 'paint_metal', tint: [0.42, 0.44, 0.46], rough: 0.5, metal: 1 },
  // the riot guard's shield: painted steel, a rubber edge, a tinted viewport, a reflective band
  shield_paint: { set: 'paint_metal', tint: [0.16, 0.19, 0.24], rough: 0.55, metal: 0.6 },
  shield_rubber: { set: null, tint: [0.035, 0.035, 0.04], rough: 0.8 },
  shield_glass: { set: null, tint: [0.03, 0.045, 0.06], rough: 0.06, metal: 0.2 },
  shield_band: { set: null, tint: [0.62, 0.62, 0.58], rough: 0.45 },
  baton: { set: null, tint: [0.025, 0.025, 0.028], rough: 0.55 }, baton_grip: { set: null, tint: [0.04, 0.04, 0.045], rough: 0.9 },
  comb: { set: null, tint: [0.72, 0.42, 0.12], rough: 0.25 }, // a pocket comb in amber plastic (black did not show against his hair)
};

const THEMES = [
  { name: 'alley', ground: 'ground_alley', pave: 'pave_alley', facade: 'facade_alley', wall: 'brick', trim: 'plaster', base: 'brick_dark', bulb: 'bulb', hmin: 8, hmax: 15 },
  { name: 'docks', ground: 'ground_docks', pave: 'pave_docks', facade: 'facade_docks', wall: 'metal', trim: 'steel', base: 'plate', bulb: 'bulb', hmin: 7, hmax: 12 },
  { name: 'arcade', ground: 'ground_arcade', pave: 'pave_arcade', facade: 'facade_arcade', wall: 'plaster', trim: 'steel_dark', base: 'steel_dark', bulb: 'neon_cyan', hmin: 8, hmax: 13 },
  { name: 'factory', ground: 'ground_roof', pave: 'pave_roof', facade: 'facade_factory', wall: 'plate', trim: 'steel_dark', base: 'plate', bulb: 'bulb', hmin: 9, hmax: 16 },
];
const X0 = -34, X1 = 108;

function lampPost(m, x, bulb) {
  m.cyl('steel_dark', [x, 2.3, -4.2], 0.08, 4.4, { n: 12, uv: 1 });
  m.cyl('steel_dark', [x, 0.35, -4.2], 0.16, 0.4, { n: 12, uv: 1 });
  m.box('steel_dark', [x, 4.45, -3.7], [0.12, 0.1, 1.1], { uv: 1 });
  m.box('steel_dark', [x, 4.4, -3.1], [0.5, 0.12, 0.42], { uv: 1 });
  m.box(bulb, [x, 4.32, -3.1], [0.42, 0.04, 0.32], { uv: 1 });
}

// ── the facade grid ────────────────────────────────────────────────────────────────────────────────────────────────
// The window textures have 4 x 4 cells per FT metres: a bay (one window column) is BAY metres wide and a floor BAY metres
// tall. A building is MARGIN + n bays + MARGIN wide, its grid starts on the plinth top (y0), its height is whole floors
// plus a parapet. Buildings fill the street between lamp posts (every 11 m from x = 2, where the game puts the lamp
// lights), so a lamp post always stands in a gap between buildings, never in front of a window; gaps are a seam or an
// alley. Doors replace a ground-floor bay, shopfronts two, pipes run down bay boundaries, fire escapes and signs sit on
// window columns and floor lines: nothing overlaps a window.
const FT = 7.2, BAY = FT / 4, MARGIN = 0.3;
const bw = (n) => n * BAY + 2 * MARGIN;
function layout(stage, th) {
  const out = [];
  let bi = 0;
  const floorsMin = Math.max(3, Math.round((th.hmin - 1) / BAY)), floorsMax = Math.max(floorsMin + 1, Math.round((th.hmax - 1) / BAY));
  const put = (x0, n) => {
    const y0 = 0.95, fl = floorsMin + Math.floor(hf(bi, stage + 2) * (floorsMax - floorsMin + 1));
    const B = { bi, n, x0: x0 + MARGIN, y0, w: bw(n), cx: x0 + bw(n) / 2, h: y0 + fl * BAY + 0.35, floors: fl, zf: -6.0 - hf(bi, 9) * 0.4 };
    B.door = hf(bi, 11) > 0.3 ? Math.floor(hf(bi, 12) * n) : -1;
    B.shop = n >= 3 && hf(bi, 14) > 0.55 ? Math.floor(hf(bi, 15) * (n - 1)) : -1;
    if (B.shop >= 0 && B.door >= B.shop && B.door <= B.shop + 1) B.door = B.shop + 2 < n ? B.shop + 2 : B.shop - 1 >= 0 ? B.shop - 1 : -1;
    B.pipe = hf(bi, 13) > 0.5 ? 1 + Math.floor(hf(bi, 16) * (n - 1)) : -1; // an inner boundary between two bays
    out.push(B); bi++;
  };
  // [buildings' bay counts, inner gap] per 11 m segment; the rest of the segment is the gap around the lamp post
  const FILL = [[[5], 0], [[4], 0], [[2, 2], 0.4], [[3, 2], 0.2], [[2, 3], 0.2], [[3], 0]];
  for (let L = 2 - 11 * Math.ceil((2 - X0) / 11); L < X1 + 11; L += 11) {
    const k = Math.floor(hf(Math.round(L) + 500, stage + 61) * FILL.length);
    const [ns, inner] = FILL[k];
    const total = ns.reduce((a, n) => a + bw(n), 0) + inner * (ns.length - 1);
    let x = L + (11 - total) / 2; // centred between two lamp posts: the gaps at both posts are equal
    for (const n of ns) { put(x, n); x += bw(n) + inner; }
  }
  return out;
}

function street(m, th, stage) {
  // roadway, kerb, pavement
  m.box('g', [(X0 + X1) / 2, -0.15, 1.2], [X1 - X0, 0.3, 9.2], { uv: stage === 2 ? 20 : 4 });
  m.box('p', [(X0 + X1) / 2, 0.085, -3.575], [X1 - X0, 0.17, 0.35], { uv: 1 });
  m.box('p', [(X0 + X1) / 2, 0.085, -4.95], [X1 - X0, 0.17, 2.4], { uv: 2 });
  // kerb every few metres: a dark joint line is in the texture; add a drain grate and manholes
  for (let x = X0 + 2; x < X1; x += 9 + hf(x, 3) * 5) m.box('steel_dark', [x, 0.01, -3.1], [0.9, 0.02, 0.24], { uv: 1 });
  // the street's far lane edge: a deep void under the camera view
  // building row A, close behind the pavement: every building is laid out on its facade grid first (layout())
  for (const B of layout(stage, th)) {
    const { cx, w, h, zf, bi, x0, y0, n } = B, d = 5;
    // the window texture's cells (BAY metres square) start exactly at the building's first bay and the plinth top
    m.box({ front: th.facade, side: th.wall, top: th.trim }, [cx, h / 2, zf - d / 2], [w, h, d], { uv: 2.4, facade: { tile: FT, ox: -x0 / FT, oy: y0 / FT } });
    // plinth (below the grid), cornice, pilasters on the side margins (never over a window)
    m.box(th.base, [cx, (y0 - 0.05) / 2, zf + 0.04], [w + 0.1, y0 - 0.05, 0.16], { uv: 2 });
    m.box(th.trim, [cx, h + 0.17, zf + 0.1], [w + 0.3, 0.35, 0.5], { uv: 1.5 });
    m.box(th.trim, [cx, h - 0.2, zf + 0.05], [w + 0.1, 0.12, 0.2], { uv: 1.5 });
    for (const sd of [-1, 1]) m.box(th.trim, [cx + sd * (w / 2 - MARGIN / 2), h / 2, zf + 0.07], [MARGIN - 0.04, h, 0.16], { uv: 1.5 });
    // a door replaces one ground-floor bay (it covers that bay's window and nothing else)
    if (B.door >= 0) {
      const dx = x0 + (B.door + 0.5) * BAY;
      m.box('steel_dark', [dx, 1.25, zf + 0.12], [1.3, 2.5, 0.12], { uv: 1 });
      m.box(th.trim, [dx, 2.55, zf + 0.15], [1.6, 0.14, 0.2], { uv: 1 });
      m.box('steel_yellow', [dx + 0.45, 1.2, zf + 0.2], [0.05, 0.2, 0.05], { uv: 1 });
    }
    // a shopfront over two ground-floor bays: a dark glass front in a frame, a lit sign band above it
    if (B.shop >= 0) {
      const sx = x0 + (B.shop + 1) * BAY, sw = 2 * BAY - 0.2;
      m.box('steel_dark', [sx, y0 + BAY / 2 - 0.1, zf + 0.1], [sw + 0.12, BAY + 0.1, 0.12], { uv: 1 });
      m.box('plastic', [sx, y0 + BAY / 2 - 0.1, zf + 0.17], [sw - 0.1, BAY - 0.15, 0.04], { uv: 1 });
      m.box(['neon_amber', 'neon_pink', 'neon_cyan', 'glow_orange'][bi % 4], [sx, y0 + BAY + 0.12, zf + 0.18], [sw * 0.8, 0.22, 0.05], { uv: 1 });
    }
    // a drain pipe down a bay boundary (the wall strip between two window columns)
    if (B.pipe >= 0) m.cyl('steel', [x0 + B.pipe * BAY, h / 2, zf + 0.2], 0.07, h, { n: 10, uv: 1 });
    stageDressing(m, th, stage, B);
  }
  // row B, taller, further back: whole cells of its own window tile, so no window is cut either
  let bx = X0 - 6, bi = 100;
  while (bx < X1 + 10) {
    const FB = 10, cb = FB / 4, nb = 3 + Math.floor(hf(bi, stage + 3) * 3), w = nb * cb, fl = 6 + Math.floor(hf(bi, stage + 4) * 6), h = fl * cb + 0.6;
    m.box({ front: 'facade_far', side: th.wall, top: th.trim }, [bx + w / 2, h / 2, -17 - hf(bi, 9) * 3], [w, h, 8], { uv: 3, facade: { tile: FB, ox: -bx / FB, oy: 0 } });
    bx += w + 0.5 + hf(bi, 7) * 1.5; bi++;
  }
  // lamp posts every 11 m
  for (let x = 2; x < X1; x += 11) lampPost(m, x, th.bulb);
}

function freeBay(b, salt) {
  for (let i=0; i<b.n; i++) {
    const j = (Math.floor(hf(b.bi,salt)*b.n)+i)%b.n;
    if (j!==b.door && !(b.shop>=0 && (j===b.shop || j===b.shop+1))) return j;
  }
  return -1;
}

// Both the baked shell and its removable detail share the same footprint.
function freightStack(b) {
  const x=b.cx+(hf(b.bi,33)-.5)*2;
  const door=b.door<0 ? Infinity : b.x0+(b.door+.5)*BAY;
  if (hf(b.bi,31)<=.45 || Math.abs(door-x)<=3.8) return null;
  return {x,count:1+Math.floor(hf(b.bi,32)*2.99)};
}

function stageDressing(m, th, stage, B) {
  const { cx, w, h, zf, bi, x0, y0, n } = B;
  if (stage === 0) {
    // fire escape landings and ladders on some buildings: centred on a window column, landings on the floor lines
    if (hf(bi, 21) > 0.5 && B.floors >= 4) {
      const fx = x0 + (Math.floor(hf(bi, 22) * n) + 0.5) * BAY;
      for (let k = 0; k < Math.min(3, B.floors - 2); k++) {
        const y = y0 + (k + 2) * BAY;
        m.box('plate', [fx, y, zf + 0.75], [2.4, 0.08, 1.3], { uv: 1.2 });
        m.box('steel_dark', [fx, y + 0.5, zf + 1.4], [2.4, 0.05, 0.05], { uv: 1 });
        for (const sd of [-1, 1]) m.box('steel_dark', [fx + sd * 1.2, y + 0.25, zf + 1.4], [0.05, 0.5, 0.05], { uv: 1 });
        // stair run down to the landing below
        for (let s = 0; s < 8; s++) m.box('plate', [fx + 1.0 - s * 0.0, y - 0.22 - s * 0.36, zf + 0.5 + s * 0.0 + 0.9], [0.8, 0.05, 0.28], { uv: 1 });
      }
    }
  } else if (stage === 1) {
    // a stack of containers against some buildings
    const stack = freightStack(B);
    if (stack) {
      const mats = ['metal_red', 'metal_green', 'metal'];
      const cw = 6.0, ch = 2.5, {x:cx0,count:n} = stack;
      for (let k = 0; k < n; k++) {
        const mt = mats[Math.floor(hf(bi, 34 + k) * 3) % 3];
        m.box({ front: mt, back: mt, left: mt, right: mt, top: mt, bottom: mt }, [cx0, 0.17 + ch / 2 + k * ch, zf + 1.4], [cw, ch, 2.4], { uv: 2.4 });
        for (let r = 0; r < 3; r++) m.box('steel_dark', [cx0 - cw / 2 + 0.05, 0.17 + ch / 2 + k * ch, zf + 1.4 + (r - 1) * 0.6], [0.04, ch - 0.1, 0.08], { uv: 1 });
        m.box('steel_dark', [cx0, 0.17 + k * ch + 0.08, zf + 1.4], [cw + 0.1, 0.16, 2.5], { uv: 1 });
      }
    }
    // bollards on the kerb
    if (hf(bi, 35) > 0.3) {
      m.cyl('steel_dark', [cx - 1, 0.45, -3.2], 0.13, 0.55, { n: 10, uv: 1 });
      m.cyl('steel_yellow', [cx - 1, 0.62, -3.2], 0.135, 0.12, { n: 10, uv: 1 });
    }
  } else if (stage === 2) {
    // glowing kerb strip and a neon sign hung out from some buildings
    m.box(['neon_pink', 'neon_cyan', 'neon_violet', 'neon_amber'][bi % 4], [cx, 0.19, -3.45], [w * 0.9, 0.025, 0.05], { uv: 1 });
    if (hf(bi, 41) > 0.5 && n >= 2) { // a blade sign on the wall strip between two window columns, across a floor line
      const nm = ['neon_pink', 'neon_cyan', 'neon_amber'][Math.floor(hf(bi, 42) * 3) % 3];
      let k = 1 + Math.floor(hf(bi, 45) * (n - 1));
      if (k === B.pipe) k = k > 1 ? k - 1 : k + 1 < n ? k + 1 : -1;
      const sx = x0 + k * BAY, sy = y0 + 2 * BAY;
      if (k > 0) {
        m.box('steel_dark', [sx, sy, zf + 0.55], [0.12, 1.5, 0.6], { uv: 1 });
        m.box('steel_dark', [sx, sy, zf + 0.9], [0.5, 1.4, 0.08], { uv: 1 });
        m.box(nm, [sx, sy, zf + 0.96], [0.36, 1.2, 0.03], { uv: 1 });
      }
    }
    // an arcade cabinet against a bay with no door or shopfront
    const cb = freeBay(B,44);
    if (hf(bi, 43) > 0.55 && cb >= 0) {
      const ax = x0 + (cb + 0.5) * BAY;
      m.box('steel_dark', [ax, 0.17 + 0.9, -4.6], [0.8, 1.8, 0.7], { uv: 1 });
      m.box('screen', [ax, 0.17 + 1.2, -4.24], [0.6, 0.5, 0.03], { uv: 1 });
      m.box(['neon_pink', 'neon_cyan', 'neon_amber'][bi % 3], [ax, 0.17 + 0.6, -4.24], [0.5, 0.06, 0.03], { uv: 1 });
    }
  } else {
    // roof: pipes along the wall, vents, a tank
    // pipes along the plinth and along the first floor line, between the window rows
    m.cyl('steel', [cx, y0 - 0.3, zf + 0.35], 0.12, w + 0.2, { axis: 'x', n: 12, uv: 1.2 });
    m.cyl('steel_dark', [cx, y0 + BAY, zf + 0.35], 0.08, w + 0.2, { axis: 'x', n: 10, uv: 1 });
    if (hf(bi, 51) > 0.5) {
      const vb = freeBay(B,52), vx = vb >= 0 ? x0 + (vb + 0.5) * BAY : cx;
      m.box('steel', [vx, 0.17 + 0.5, -4.7], [1.0, 1.0, 0.9], { uv: 1.2 });
      m.box('steel_dark', [vx, 0.17 + 1.05, -4.7], [1.1, 0.1, 1.0], { uv: 1 });
      m.cyl('glow_orange', [vx, 0.17 + 0.9, -4.2], 0.2, 0.02, { axis: 'z', n: 12, uv: 1, r1: 0.2 });
    }
    if (hf(bi, 53) > 0.75) {
      m.cyl('steel_red', [cx, 5.4, zf - 1.6], 1.2, 2.4, { n: 20, uv: 2 });
      for (const sd of [-1, 1]) m.box('steel_dark', [cx + sd * 0.8, 2.5, zf - 1.6], [0.12, 4.2, 0.12], { uv: 1 });
    }
  }
}

function writeStage(i) {
  const th = THEMES[i];
  const glb = new Glb(), M = new Mats(glb);
  DEFS['g'] = DEFS[th.ground]; DEFS['p'] = DEFS[th.pave];
  const m = new Mesher();
  street(m, th, i);
  const mi = {};
  for (const k of m.groups.keys()) mi[k] = M.get(k);
  const mesh = glb.mesh('stage' + i, m.prims(mi));
  glb.sceneNodes.push(glb.node({ name: 'Scenery', mesh }));
  glb.write(join(OUT, `stage${i}.glb`));
  console.log('stage', i, [...m.groups].reduce((a, [, g]) => a + g.idx.length / 3, 0), 'tris');
}

// ── breakable props, centred on the origin so the game places them by centre ──
function writeProp(name, fn) {
  const glb = new Glb(), M = new Mats(glb), m = new Mesher();
  fn(m);
  const mi = {};
  for (const k of m.groups.keys()) mi[k] = M.get(k);
  glb.sceneNodes.push(glb.node({ name, mesh: glb.mesh(name, m.prims(mi)) }));
  glb.write(join(OUT, `${name}.glb`));
  console.log(name);
}
// Pruned street trees. The curb runs at z=-3.4, game traffic stays
// in front of it. Keep the low forks above the standing fighters.
function streetTree(m, x, seed) {
  const z = -4.27;
  let count = 0;
  const rand = () => hf(seed+371, ++count);
  const mix = (a,b,t) => a+(b-a)*t;
  const bed = (mat,y,w,h,d) => m.box(mat,[x,y,z],[w,h,d],{uv:1});
  bed('slate',.194,1.68,.056,1.04);
  bed('steel_dark',.282,1.55,.16,.96);
  bed('slate',.366,1.43,.03,.84);
  // Taper each limb through a chain of shared rings. Lateral branches
  // use an oblique section so even a nearly horizontal fork has volume.
  function limb(path) {
    const g = m.g('bark');
    // Subdivide the boughs with a small irregular bend between forks.
    const knots = [path[0]];
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i];
      const knot = a.map((v,k)=>mix(v,b[k],.48));
      knot[0] += .11*(rand()-.5);
      knot[1] += .072*(rand()-.5);
      knot[2] += .15*(rand()-.5);
      knots.push(knot,b);
    }
    path = knots;
    for (let i=0; i<path.length; i++) {
      const [px,y,pz,r] = path[i];
      const prev = path[Math.max(0,i-1)], next = path[Math.min(i+1,path.length-1)];
      const a = Math.atan2(next[0]-prev[0],next[1]-prev[1]);
      const u = Math.cos(a), v = -Math.sin(a);
      const base = g.pos.length/3;
      for (let j=0; j<=7; j++) {
        const t = j*2*Math.PI/7, c = Math.cos(t), s = Math.sin(t);
        const radius = r*(1+.093*Math.sin(3*t+px*4+i*.3));
        g.pos.push(px+radius*c*u,y+radius*c*v,pz+radius*s);
        g.nrm.push(c*u,c*v,s);
        g.uv.push(y*.49,j/7);
        if (i && j) {
          const k = base+j;
          g.idx.push(k-9,k-1,k,k-9,k,k-8);
        }
      }
    }
  }
  // Small sprays catch the amber shop light at different angles. Use
  // opaque, single-sided plates, with a tilted normal at each corner.
  function spray(cx,cy,cz,size,n) {
    const warm = rand();
    for (let j=0; j<n; j++) {
      const a = 2.4*j, radius = Math.sqrt(rand())*size;
      const px = cx+radius*Math.cos(a), py = cy+radius*.57*Math.sin(a);
      const pz = cz+size*(rand()-.5);
      const angle = (rand()-.5)*2.4, l = (.09+rand()*.147)*Math.min(1,size*2.7);
      const u = l*Math.cos(angle), v = l*Math.sin(angle);
      const light = (py-cy)/size*.34+.36*warm+.64*rand();
      const mat = light>.83 ? 'ginkgo' : light>.52 ? 'ochre' : light>.18 ? 'russet' : 'slate';
      const p = (s,t,d) => [px+s*u-t*v,py+s*v+t*u,pz+d*l];
      m.quad(mat,p(-.62,0,0),p(.12,-.292,.13),p(.61,0,.18),p(.07,.255,-.08),
        null,[0,0],[.12,0],[.12,.1],[0,.1],[[0,-.28,.96],[.28,0,.96],[0,.6,.8],[-.28,0,.96]]);
    }
  }
  const lean = (rand()-.5)*.63, y = 1.84+rand()*.54, fork = x+lean;
  const wind = (rand()-.5)*.84, breadth = .76+.36*rand();
  limb([[x,.35,z,.23],[x,.66,z,.132],[x+lean*.48,1.55,z-.08,.114],
        [fork,y,z,.1],[fork-.14,y+.77,z,.084],[fork+.13,y+1.47,z,.05],[fork,y+2.05,z,.018]]);
  for (let k=0; k<6; k++) {
    const side = k%2 ? 1 : -1;
    const base = k<2 ? [fork,y,z,.083] : k<4 ? [fork-.14,y+.77,z,.061] : [fork+.13,y+1.47,z,.05];
    const dx = wind+side*breadth*(1.41+.54*rand()-.093*k);
    const end = [fork+dx,base[1]+.82+rand()*.56,z+rand()*.56-.32,.015];
    const mid = [mix(base[0],end[0],.28+.33*rand()),base[1]+.57+.29*rand(),end[2],.051];
    limb([base,mid,end]);
    const tip = [mid[0]+(.08+.46*rand())*side,mid[1]+.39+.25*rand(),mid[2]-.24,.013];
    limb([[...mid.slice(0,3),.036],tip]);
    spray(...end.slice(0,3),.61,52);
    spray(...tip.slice(0,3),.51,42);
    spray(mid[0],mid[1]+.08,mid[2]+.13,.43,29);
  }
  for (const side of [-1,1]) {
    // Dense grass around the root flare, a few leaves caught between blades.
    spray(x+side*.39,.423,z+.05,.24,16);
    for (let i=0; i<38; i++) {
      const px = x+side*(.14+rand()*.53), pz = z+(rand()-.5)*.68;
      const h = .44+rand()*.22;
      m.tri(i%3 ? 'steel_green' : 'slate',[px-.026,.38,pz],[px+.026,.38,pz],
        [px+.26*(rand()-.5),h,pz+.09],[0,.28,.96],[0,0],[.06,0],[.03,.32]);
    }
    for (let i=0; i<58; i++) {
      const px=x+side*(.34+rand()*2.32), gutter=i>=24;
      const pz = gutter ? -3.36+rand()**3*.82 : z+(rand()-.45)*1.31;
      const h=(gutter ? .018 : .177)+rand()*.007, r=.034+rand()*.052;
      m.tri(rand()<.36?'ginkgo':'ochre',[px-r,h,pz],[px,h,pz-r],[px+r,h+.019,pz+r],
        [0,1,0],[0,0],[1,0],[1,1]);
    }
  }
}

// Street furniture outside the lightmapped shell. Continue the footway through
// the alleys and build deep, ribbed door surrounds with a lit canopy.
writeProp('stoops', m => {
  // Leave the counter, arcade displays, doors and street lights clear.
  for (const x of [-15,-5.4,3.85,10.8,19,28.4,40.7,48,55.3,63.1,70.2,81,85.3,97.5])
    streetTree(m,x,Math.round(x*10));
  // Untextured leaves only need positions and normals.
  for (const mat of ["ginkgo","ochre","russet"]) m.g(mat).uv.length = 0;
  const box = (mat, x, y, z, w, h, d) => m.box(mat, [x,y,z], [w,h,d], { uv: 1.6 });
  box('steel_dark', (X0 + X1) / 2, .07, -11.15, X1 - X0, .19, 10.02);
  // Fill the slivers of sky where the two rows' alley gaps line up.
  box('steel_dark', (X0 + X1) / 2, 4, -24.2, X1 - X0, 8, .2);
  let lastEdge = null;
  for (const b of layout(0, THEMES[0])) {
    const left = b.cx - b.w / 2, gap = left - lastEdge;
    if (lastEdge !== null && gap > 1.1) {
      // An inset iron gate with a hooded strip light over the service lane.
      // Front-only pickets share one material with the other ironwork.
      const x = left - gap / 2, z = -7.58, n = Math.ceil(gap / .19);
      // Recessed service lane. Continue the wall past the gate with a
      // darker lining, conduits and cables sagging between the two posts.
      for (const side of [-1,1]) {
        const edge = x + side*(gap*.5-.05);
        box('slate',edge,3.26,-9.01,.11,6.26,5.21);
        for (const dx of [.08,.19])
          box('steel_red',edge-side*dx,2.41,-7.85,.077,4.55,.088);
        for (const y of [1.28,2.72,3.81])
          box('steel_dark',edge-side*.15,y,-7.81,.34,.066,.24);
      }
      for (let k=0;k<3;k++) {
        const point = (t,h) => [left-gap*t,
          4.19+.21*k-(.56+.22*k)*4*t*(1-t)+h,z+.35*k];
        for (let j=0;j<12;j++) {
          const a=j/12, b=(j+1)/12;
          m.quad('steel_dark',point(a,0),point(b,0),point(b,.034),point(a,.034),
            [0,0,1],[0,0],[1,0],[1,1],[0,1]);
        }
      }
      box('steel_dark',x,2.72,z,gap+.08,.19,.42);
      box('rice_paper',x,2.66,z+.22,Math.min(gap*.7,1.38),.052,.024);
      for (const y of [.33,1.39,2.27]) box('steel_dark',x,y,z,gap,.063,.065);
      for (let i=0; i<n; i++) {
        const px=left-gap*(i+.5)/n, w=.022, f=z+.038;
        m.quad('steel_dark',[px-w,.23,f],[px+w,.23,f],[px+w,2.42,f],[px-w,2.42,f],
          [0,0,1],[0,1],[.04,1],[.04,0],[0,0]);
      }
      box('steel_dark',x,1.45,z+.07,.066,2.32,.074);
      box('steel_red',x-.31,1.59,z+.083,.42,.26,.036);
      box('label',x-.31,1.59,z+.11,.29,.054,.022);
    }
    lastEdge = b.cx + b.w / 2;
    if (b.shop >= 0) {
      // Record store displays. Recessed shelves, sleeves with contrasting
      // centres and a dark mullion between each pair of display bays.
      const x=b.x0+(b.shop+1)*BAY, z=b.zf+.24;
      for (const side of [-1,1]) {
        const sx=x+side*.81;
        box('slate',sx,1.74,z,1.59,1.6,.056);
        for (let row=0;row<3;row++) {
          const y=1.06+.47*row;
          box('steel_dark',sx,y,z+.091,1.57,.045,.16);
          for (let col=0;col<4;col++) {
            const px=sx+(col-1.5)*.37;
            const k=Math.floor(hf(b.bi*8+col+side*2,row+8)*4);
            const sleeve=['steel_red','label','steel_green','slate','slate'][k];
            box(sleeve,px,y+.198,z+.063,.321,.339,.043);
            box(k===1?'slate':'label',px,y+.25,z+.089,.169,.087,.016);
          }
        }
        box('rice_paper',sx,2.48,z+.066,1.45,.037,.08);
      }
      for (const dx of [-1.63,0,1.63]) box('steel_dark',x+dx,1.73,z+.13,.056,1.63,.14);
    }
    // Narrow ramen shop under a striped canvas awning. Use the existing
    // facade grid to leave the doors and the upper flats accessible.
    if (b.bi === 4 || (b.bi > 6 && b.bi % 5 === 1 && b.n >= 3)) {
      const first = b.door === 0 ? 1 : 0;
      if (b.door < first || b.door > first+1) {
        const x = b.x0 + (first+1)*BAY, z = b.zf, w = 3.46;
        // A lit serving hatch sits proud of the existing brick shell. The
        // counter, bottles and stools share the awning's material groups.
        box('steel_dark',x,1.22,z+.22,w,2.08,.16);
        box('rice_paper',x,1.64,z+.315,w-.2,.89,.015);
        for (let j=-4; j<=4; j++) box('steel_dark',x+j*.36,1.64,z+.36,.036,.91,.055);
        for (const h of [1.51,1.85]) box('steel_dark',x,h,z+.37,w-.16,.033,.05);
        box('steel_red',x,.68,z+.385,w,.95,.16);
        for (let j=-10; j<=10; j++) box('steel_dark',x+j*.16,.7,z+.49,.041,.9,.05);
        box('steel_dark',x,1.14,z+.69,w+.06,.115,.9);
        box('label',x,1.16,z+1.14,w+.06,.024,.018);
        for (const side of [-1,1]) {
          box('steel_dark',x+side*1.65,1.25,z+.48,.14,2.14,.58);
          for (let j=0; j<3; j++) {
            const px=x+side*(.83+.13*j);
            box(j===1?'steel_red':'steel_dark',px,1.29,z+.71,.092,.18,.09);
            box('label',px,1.395,z+.71,.046,.035,.046);
          }
        }
        for (let j=-1; j<=1; j++) {
          const px=x+.87*j, pz=z+1.45;
          // The sidewalk tops out at 17 cm. Stamp the actor falloff
          // beneath each plinth in one transparent group for the block.
          const q=(u,v)=>[px+u*.58,.173,pz+v*.58];
          m.quad('contact',q(-1,1),q(1,1),q(1,-1),q(-1,-1),[0,1,0],[0,1],[1,1],[1,0],[0,0]);
          for (const [h,r,d,mat] of [[.205,.22,.07,'steel_dark'],[.53,.044,.63,'steel_dark'],[.82,.212,.093,'steel_red']])
            m.cyl(mat,[px,h,pz],r,d,{n:10,uv:1});
        }
        // A foot rail, with brackets fastened through the red front.
        m.cyl('steel_dark',[x,.43,z+1.025],.029,3.18,{axis:'x',n:8});
        for (const dx of [-1.52,-.48,.48,1.52])
          box('steel_dark',x+dx,.43,z+.74,.046,.052,.57);
        // Place settings at the two outside stools. Keep the middle clear
        // behind the player's silhouette. Heights start at the bar top.
        for (const side of [-1,1]) {
          const px=x+(side<0 ? -.72 : .62), pz=z+.948;
          const pot=(mat,y,r,r1,h,caps=false) =>
            m.cyl(mat,[px,1.198+y,pz],r,h,{r1,n:14,caps});
          pot('steel_red',.013,.078,.078,.026);
          pot('label',.069,.078,.158,.086);
          pot('steel_red',.118,.158,.163,.012);
          pot('label',.13,.163,.165,.012,true);
          pot('steel_dark',.137,.148,.148,.004,true);
          // Fan of bamboo chopsticks in a lacquer cup behind the bowl.
          const cx=x+side*1.27;
          m.cyl('steel_red',[cx,1.276,z+.83],.064,.157,{n:9});
          for (let i=-2;i<=2;i++) {
            const edge=(t,k)=>[cx+i*(.016+t*.024)+k,1.35+t*(.14+.021*Math.cos(i*2)),z+.83];
            m.quad('label',edge(0,-.007),edge(0,.007),edge(1,.009),edge(1,-.009),
              [0,0,1],[0,0],[1,0],[1,1],[0,1]);
          }
        }
        // Indigo noren hang in short panels below the awning.
        for (let j=-2; j<=2; j++) {
          // Give each panel its own fold and hem. The centre panel
          // carries a rising sun above a rice bowl.
          const px=x+j*.484, h=1.687+.021*Math.sin(4*j+.2);
          const cloth=(u,v,d=0)=>[px+u*.46,h+(2.05-h)*v,
            z+1.09+.028*Math.cos(7*u+j*.53)*(1-.65*v)+d];
          const normal=(u,v)=>{
            const a=7*u+j*.53, dx=.028*7*Math.sin(a)*(1-.65*v)/.46;
            const dy=.028*.65*Math.cos(a)/(2.05-h), len=Math.hypot(dx,dy,1);
            return [dx/len,dy/len,1/len];
          };
          for (let k=0;k<6;k++) {
            const l=k/6-.5,r=l+1/6;
            for (const [b,t,mat] of [[0,.06,'steel_dark'],[.06,.107,'label'],[.107,1,'steel_dark']])
              m.quad(mat,cloth(l,b),cloth(r,b),cloth(r,t),cloth(l,t),
                null,[l,b],[r,b],[r,t],[l,t],[normal(l,b),normal(r,b),normal(r,t),normal(l,t)]);
          }
          if (j===0) {
            m.cyl('steel_red',[px,1.91,z+1.124],.055,.01,{axis:'z',n:16});
            box('label',px,1.867,z+1.135,.263,.017,.012);
            m.quad('label',[px-.045,1.795,z+1.134],[px+.045,1.795,z+1.134],
              [px+.116,1.847,z+1.134],[px-.116,1.847,z+1.134],[0,0,1],[0,0],[1,0],[1,1],[0,1]);
            box('label',px,1.783,z+1.135,.098,.014,.012);
          }
        }
        box('steel_green',x,2.72,z+.39,w+.1,.81,.39);
        for (const y of [2.38,3.06]) box('label',x,y,z+.595,w+.06,.035,.04);
        const glyphs = [
          [[0,0,0,1],[0,1,.5,.45],[.5,.45,1,1],[1,1,1,0]],
          [[.12,1,.88,1],[.5,1,.5,0],[.12,0,.88,0]],
          [[1,1,0,1],[0,1,0,.52],[0,.52,1,.52],[1,.52,1,0],[1,0,0,0]],
          [[0,0,0,1],[0,1,1,1],[1,1,1,0],[1,0,0,0]]
        ];
        glyphs.forEach((lines,i) => {
          for (const [u,v,s,t] of lines) {
            const a = x+(i-1.5)*.61+(u-.5)*.36, y = 2.49+v*.45;
            const dx = (s-u)*.36, dy = (t-v)*.45, l = Math.hypot(dx,dy);
            const p = (k,side) => [a+k*dx-side*.028*dy/l,y+k*dy+side*.028*dx/l,z+.62];
            m.quad('neon_amber',p(-.05,-1),p(1.05,-1),p(1.05,1),p(-.05,1),[0,0,1],[0,0],[1,0],[1,1],[0,1]);
          }
        });
        for (let i=0; i<13; i++) {
          const left=x-w/2+i*w/13, right=left+w/13;
          const mat=i%2?'steel_green':'label';
          m.quad(mat,[left,2.33,z+.54],[right,2.33,z+.54],[right,2.09,z+1.19],[left,2.09,z+1.19],
            [0,.938,.347],[0,0],[1,0],[1,1],[0,1]);
          // Scalloped canvas valance with piping along its lower edge.
          const edge = (t,dy) => [left+t*(right-left),1.988-.066*Math.sin(Math.PI*t)+dy,z+1.19];
          for (let j=0;j<6;j++) {
            const a=j/6,b=(j+1)/6;
            m.quad(mat,edge(a,0),edge(b,0),[left+b*(right-left),2.09,z+1.19],
              [left+a*(right-left),2.09,z+1.19],[0,0,1],[0,1],[1,1],[1,0],[0,0]);
            m.quad('steel_red',edge(a,-.016),edge(b,-.016),edge(b,0),edge(a,0),
              [0,0,1],[0,1],[1,1],[1,0],[0,0]);
          }
        }
        for (const side of [-1,1]) {
          const px=x+side*1.47;
          // Barrel-shaped paper lanterns with thin ribs and end caps.
          const ring = (t,a) => {
            const r=.091+.067*Math.sin(Math.PI*t)**.58;
            return [px+r*Math.cos(a),1.39+.46*t,z+.96+r*Math.sin(a)];
          };
          for (let j=0;j<12;j++) {
            const a=j*Math.PI/6, b=(j+1)*Math.PI/6;
            for (let k=0;k<9;k++) {
              const u=k/9, v=(k+1)/9, lip=v-.016;
              const panel = (mat,l,h) => m.quad(mat,ring(l,a),ring(l,b),ring(h,b),ring(h,a),
                [Math.cos(a+.262),u+v-1,Math.sin(a+.262)],[0,0],[1,0],[1,1],[0,1]);
              panel('glow_orange',u,lip);
              panel('steel_red',lip,v);
            }
          }
          for (const h of [1.39,1.85]) m.cyl('steel_dark',[px,h,z+.96],.101,.05,{n:12,uv:1});
          box('steel_dark',px,1.97,z+.96,.024,.21,.024);
        }
      }
    }
    if (b.bi%3 === 0) {
      const y=2.87, z=b.zf+1.13, w=b.w-.55;
      box('steel_dark',b.cx,y,b.zf+.63,w,.12,1.08);
      for (const h of [.38,.82]) box('steel_dark',b.cx,y+h,z,w,.043,.048);
      const n=Math.ceil(w/.32);
      for (let j=0;j<=n;j++) box('steel_dark',b.cx+w*(j/n-.5),y+.42,z,.036,.84,.043);
    }
    if (b.door < 0) continue;
    const x = b.x0 + (b.door + .5) * BAY, z = b.zf;
    const paint = b.bi % 2 ? 'steel_green' : 'steel_red';
    for (const side of [-1,1]) {
      box('steel_dark', x + side * .71, 1.34, z + .26, .10, 2.36, .36);
      box(paint, x + side * .69, 1.34, z + .46, .055, 2.36, .05);
    }
    for (let j = 0; j < 3; j++) box('steel_dark', x, .22 + j * .105, z + .62 - j * .16, 1.57, .105, .88 - j * .32);
    box(paint, x, 2.64, z + .65, 1.85, .20, 1.22);
    box('neon_amber', x, 2.535, z + 1.23, 1.52, .045, .07);
    for (let i = -3; i <= 3; i++) box('steel_dark', x + i * .16, 1.91, z + .20, .039, .73, .045);
  }
});
// The loading bays stand forward of the baked warehouse shells. Keep the
// shutters and their bumpers behind the walkable edge of the quay.
writeProp('quay', m => {
  const box = (mat,x,y,z,w,h,d) => m.box(mat,[x,y,z],[w,h,d],{uv:1.35});
  // Narrow spans facing the street share one front-facing strip.
  function strip(mat,x0,y0,x1,y1,z,w) {
    const s=w*.5/Math.hypot(x1-x0,y1-y0), dx=(y1-y0)*s, dy=(x0-x1)*s;
    m.quad(mat,[x0+dx,y0+dy,z],[x1+dx,y1+dy,z],[x1-dx,y1-dy,z],[x0-dx,y0-dy,z],
      [0,0,1],[0,0],[1,0],[1,.12],[0,.12]);
  }
  function cable(x0,x1,y,z,drop) {
    let last=y;
    for(let j=1;j<=16;j++) {
      const t=j/16, h=y-4*t*(1-t)*drop;
      strip('slate',x0+(x1-x0)*(j-1)/16,last,x0+(x1-x0)*t,h,z,.029);
      last=h;
    }
  }
  // The long side faces the camera. Keep the colour of the corrugated
  // shell visible between the corner posts and put the bars on the ends.
  function freight(b, stack) {
    const {x,count}=stack, front=b.zf+2.6;
    for (let i=0;i<count;i++) {
      const y=.17+i*2.5, id=b.bi*3+i;
      for (const s of [-1,1]) {
        const post=x+s*2.945;
        box('steel_dark',post,y+1.25,front,.122,2.38,.143);
        box('slate',x,y+1.25+s*1.174,front,5.88,.116,.108);
        for (const h of [.12,2.38]) {
          box('steel_dark',post,y+h,front,.205,.202,.202);
          strip('slate',post-.051,y+h,post+.051,y+h,front+.105,.083);
          for(let j=0;j<3;j++) {
            const u=post-s*(.23+j*.14);
            strip('packing',u-.03,y+h-.044,u+.03,y+h+.044,front+.063,.073);
          }
        }
      }
      const door=x+3;
      for (const d of [.38,.96,1.44,2.02]) {
        box('steel_dark',door+.041,y+1.25,front-d,.087,2.36,.047);
        for (const h of [.28,1.19,2.2])
          box('slate',door+.054,y+h,front-d,.12,.075,.13);
        box('label',door+.094,y+.89,front-d+.117,.035,.049,.254);
      }
      // A setting sun over two wave crests distinguishes the shipping
      // line from the directional arrows used for player guidance.
      const logo=x+(id%2 ? -1.67 : 1.67), paper=front+.024;
      const rim=j=>[logo+.44*Math.cos(j*Math.PI/18),y+1.32+.44*Math.sin(j*Math.PI/18),paper];
      for (let j=0;j<18;j++)
        m.tri('label',[logo,y+1.32,paper],rim(j),rim(j+1),[0,0,1],[0,0],[1,0],[0,1]);
      for (const h of [1.15,.98]) {
        const wave=(j,d)=>[logo+j*.049,y+h+.045*Math.sin(j*Math.PI/6)+d,paper];
        for(let j=-12;j<12;j++)
          m.quad('label',wave(j,-.04),wave(j+1,-.04),wave(j+1,.04),wave(j,.04),
            [0,0,1],[0,0],[1,0],[1,1],[0,1]);
      }
      for (let j=-2;j<=2;j++)
        strip('label',x+j*1.14-.097,y+.22,x+j*1.14+.097,y+.22,paper,.067);
      const u=x+(id%2 ? 2.48 : -2.48);
      strip('label',u-.18,y+1.88,u+.18,y+1.88,paper,.37);
      for (let j=0;j<4;j++)
        strip('slate',u-.135,y+1.98-j*.067,u+(j%2 ? .013 : .14),y+1.98-j*.067,paper+.008,.028);
      strip('oxide',u-.15,y+1.5,u+.15,y+1.5,paper,.16);
    }
  }
  // A rescue station on the blank panel beside each personnel door.
  function lifering(x,z) {
    box('slate',x,1.54,z,.94,1.17,.084);
    box('oxide',x,2.146,z+.045,1.03,.071,.27);
    strip('label',x-.326,1.056,x+.326,1.056,z+.058,.039);
    for(let i=0;i<24;i++) {
      const ink=i%6<2 ? 'label' : 'oxide';
      const loop=(a,r,d)=>[x+Math.cos(a)*r,1.59+Math.sin(a)*r,z+d];
      const a=i*Math.PI/12, b=(i+1)*Math.PI/12;
      const section=[[.244,.098],[.266,.17],[.345,.196],[.38,.14],[.38,.052]];
      for(let k=1;k<section.length;k++) {
        const [r,d]=section[k-1], [s,h]=section[k];
        const n=Math.hypot(s-r,h-d), side=(d-h)/n;
        m.quad(ink,loop(a,r,d),loop(a,s,h),loop(b,s,h),loop(b,r,d),
          [side*Math.cos((a+b)/2),side*Math.sin((a+b)/2),(s-r)/n],
          [0,0],[1,0],[1,1],[0,1]);
      }
    }
  }
  box('slate', (X0+X1)/2,.07,-11.15,X1-X0,.19,10.02);
  box('slate', (X0+X1)/2,4,-15.9,X1-X0,8,.2);
  let end;
  for (const b of layout(1,THEMES[1])) {
    const x = b.cx, z = b.zf+.37, left = x-b.w/2;
    if (end !== undefined && left-end > .85) {
      const gap = left-end, mid = left-gap/2;
      for (const side of [-1,1]) box('slate',mid+side*(gap*.5-.045),3,-8.95,.09,5.72,5.1);
      if (gap > 3) {
        // Stagger the tank farm in depth for parallax down the wider lanes.
        for (let i=0;i<3;i++) {
          const px=mid+(i-1)*1.64, pz=-12.3-i*.94;
          const h=2.91+hf(b.bi,i+62)*2.26;
          m.cyl('steel_dark',[px,h*.5,pz],.84,h,{n:12,uv:1.5});
          for (const y of [.56,h*.55,h-.12])
            m.cyl('slate',[px,y,pz],.87,.09,{n:12,uv:1});
          box('slate',px,h+.23,pz,.16,.48,.16);
          box('glow_orange',px,h+.51,pz,.118,.119,.118);
        }
      }
      // Overhead steam lines span the lane. A service railing leaves
      // sight lines into the space behind the sheds.
      for (const y of [3.48,3.84]) {
        box('steel_dark',mid,y,-7.04,gap+.24,.23,.27);
        for (const side of [-1,1]) box('oxide',mid+side*gap*.36,y,-7.04,.09,.33,.35);
      }
      for (const y of [.38,.89,1.28]) box('oxide',mid,y,-7.5,gap,.052,.06);
      const n = Math.ceil(gap/.92);
      for (let j=0;j<=n;j++) box('slate',end+j*gap/n,.74,-7.5,.074,1.17,.09);
    }
    end = left+b.w;
    // Extend the baked bollards to the road and socket them in cast feet.
    if (hf(b.bi,35)>.3) {
      m.cyl('slate',[x-1,.108,-3.2],.147,.216,{n:10,uv:1});
      m.cyl('steel_dark',[x-1,.038,-3.2],.198,.074,{n:10,uv:1});
    }
    // Skip the container stacks. Alternate a service entrance with a
    // roll-up freight door on the narrowest buildings.
    const stack = freightStack(b);
    if (stack) {
      freight(b,stack);
      continue;
    }
    if (b.n===2 && b.bi%2===0) {
      const dx = b.door < 0 ? x : b.x0+(b.door+.5)*BAY;
      lifering(2*x-dx,z-.23);
      box('slate',dx,2.71,z+.22,1.86,.16,1.32);
      box('sodium',dx,2.61,z+.81,1.34,.056,.08);
      for (const side of [-1,1]) box('oxide',dx+side*.76,1.39,z,.114,2.45,.31);
      continue;
    }
    const w=Math.min(4.7,b.w-.91);
    // Service cables dip between steel eyes above the rolling door.
    for (const side of [-1,1]) box('slate',x+side*w*.5,4.17,z-.12,.076,.39,.68);
    cable(x-w*.5,x+w*.5,4.28,z+.18,.46+.3*hf(b.bi,65));
    cable(x-w*.5,x+w*.5,4.12,z+.19,.68+.21*hf(b.bi,66));
    box('slate',x,1.59,z,w+.38,2.86,.18);
    const open = b.bi%3===2;
    if (open) {
      // Warm light through the back grille behind strapped freight.
      box('sodium',x,1.36,z+.104,w-.19,.58,.022);
      for (let i=-4;i<=4;i++) box('slate',x+i*w*.095,1.36,z+.13,.054,.61,.046);
      for (let i=0;i<3;i++) {
        const px=x+(i-1)*.88;
        box('slate',px,.25,z+.57,.86,.16,.86);
        for (let j=0;j<(i===0 ? 2 : 1);j++) {
          const h=.66+.66*j;
          box('packing',px,h,z+.56,.82,.65,.8);
          for (const side of [-1,1]) box('slate',px+side*.26,h,z+.97,.034,.65,.022);
          box('label',px+.11,h+.14,z+.97,.15,.11,.012);
        }
      }
    }
    for (let j=open ? 9 : 0;j<15;j++)
      box('steel_dark',x,.34+j*.166,z+.118,w,.148,.076);
    // Transom lights, gasket and centre rails of the loading door.
    const px=x+.51, span=w-1.31;
    box('slate',px,2.16,z+.189,span,.595,.062);
    const panes = Math.floor(span/.45);
    for (let j=0;j<panes;j++) {
      const u=px+span*((j+.5)/panes-.5);
      box(hf(b.bi,j+103)>.22 ? 'sodium' : 'steel_dark',u,2.16,z+.23,span/panes-.066,.45,.021);
    }
    strip('slate',px-span/2,2.199,px+span/2,2.199,z+.248,.041);
    box('oxide',x,2.98,z+.25,w+.55,.24,.97);
    // Ribbed fascia and alternating safety paint along the floor sill.
    for(let i=-5;i<=5;i++) box('slate',x+i*w/11,2.981,z+.749,.038,.231,.033);
    if (!open) {
      box('slate',x,.317,z+.184,w,.218,.105);
      const count=Math.floor(w/.35);
      for(let j=0;j<count;j++) {
        const u=x+w*((j+.5)/count-.5);
        strip('packing',u-.072,.235,u+.072,.397,z+.248,.133);
      }
    }
    box('slate',x,2.82,z+.54,w+.35,.092,.29);
    box('glow_orange',x,2.76,z+.69,w*.44,.065,.082);
    for (const side of [-1,1]) {
      const px=x+side*(w/2+.09);
      box('oxide',px,1.55,z+.17,.15,2.77,.24);
      box('slate',px,2.284,z+.35,.21,.49,.131);
      for (const k of [-1,1]) m.cyl(k===(open?1:-1)?'glow_orange':'steel_dark',
        [px,2.284+.106*k,z+.433],.068,.055,{axis:'z',n:8});
      box('slate',px,.78,z+.37,.25,1.21,.22);
      for (let j=0;j<3;j++) box('label',px,.42+.34*j,z+.49,.21,.088,.034);
    }
    // Bay number plates sit above the highest stack.
    const signX = x-w*.5+.59;
    box('slate',signX,2.16,z+.185,.93,.69,.05);
    const digits = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
    for (const [j,num] of [...String(b.bi).padStart(2,'0')].entries()) {
      const cx = signX+(j-.5)*.38;
      for (const [k,[dx,dy]] of [[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]].entries()) {
        if (!digits[num].includes('abcdefg'[k])) continue;
        box('label',cx+.127*dx,2.16+.24*dy,z+.216,dx ? .051 : .25,dx ? .22 : .048,.012);
      }
    }
  }
});

// Neon Arcade. Reuse the positions of the baked cabinet shells. The
// machine faces and shop signs share five material batches along the block.
writeProp('midway', m => {
  const box = (mat,x,y,z,w,h,d) => m.box(mat,[x,y,z],[w,h,d]);
  const panel = (mat,x,y,z,w,h) => m.quad(mat,
    [x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],
    [0,0,1],[0,0],[1,0],[1,1],[0,1]);
  // Five-bit scanlines. Merge adjacent pixels into a single strip.
  const letters = {
    A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
    D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], K:[17,18,20,24,20,18,17],
    N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], R:[30,17,17,30,20,18,17],
    S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4], U:[17,17,17,17,17,17,14],
  };
  function pixels(mat, rows, x, y, z, pitch) {
    rows.forEach((bits,row) => {
      for (let col=0;col<5;) {
        if (!(bits & (16>>col))) { col++; continue; }
        const begin=col;
        while (col<5 && (bits & (16>>col))) col++;
        panel(mat,x+((begin+col)/2-2.5)*pitch,y+((rows.length-1)/2-row)*pitch,z,(col-begin)*pitch,pitch);
      }
    });
  }
  function marquee(x,z,w,word,ink) {
    box('slate',x,2.82,z+.49,w,.84,.92);
    box('plum',x,3.244,z+.53,w+.08,.055,1);
    box('plum',x,2.388,z+.53,w+.08,.055,1);
    for (const y of [2.47,3.17]) panel(ink,x,y,z+.962,w-.08,.027);
    const pitch=Math.min(.076,(w-.41)/(6*word.length-1));
    [...word].forEach((c,i)=>pixels('tube',letters[c],x+(i-(word.length-1)/2)*6*pitch,2.82,z+.968,pitch));
    const spare=(w-(word.length*6-1)*pitch)/2;
    if (spare>.32) for(const side of [-1,1]) for(let j=-1;j<=1;j++)
      panel(ink,x+side*(w-spare)/2,2.82+j*.1,z+.965,spare-.22,.039);
  }
  // Low, stepped entrance canopies alternate with the lettered signs.
  function canopy(x,z,ink) {
    box('slate',x,2.49,z+.577,2.38,.223,1.144);
    for(let i=0;i<3;i++) {
      const w=2.48-i*.43, y=2.653+i*.119;
      box('plum',x,y,z+.62,w,.117,1.17);
      panel(ink,x,y,z+1.212,w-.055,.029);
    }
    for(let i=-5;i<=5;i++) panel('tube',x+.208*i,2.49,z+1.16,.066,.057);
    box('slate',x,2.82,z+1.214,.611,.538,.076);
    pixels('tube',[4,14,31,21,4],x,2.82,z+1.26,.081);
  }
  function cabinet(x,id) {
    const ink=id%2 ? 'lagoon' : 'sherbet', alt=id%2 ? 'sherbet' : 'lagoon';
    // Recess the CRT under the visor. Break up the bright rectangle of
    // the baked screen with a dark bezel and small, steady pixel sprites.
    box('plum',x,1.862,-4.23,.87,.28,.43);
    box('slate',x,1.387,-4.205,.78,.643,.06);
    for(const side of [-1,1]) {
      box('plum',x+side*.39,1.09,-4.24,.066,1.84,.203);
      panel(ink,x+side*.39,1.09,-4.13,.023,1.73);
      for(let j=-1;j<=1;j++) panel(ink,x+side*.227,1.866+j*.053,-4.006,.212,.022);
    }
    pixels('tube',[4,14,31,21,4],x,1.865,-4.002,.036);
    for(let j=0;j<9;j++) panel('tube',x+.55*(hf(id,j+18)-.5),1.18+.398*hf(id,j+37),-4.17,.011,.011);
    pixels(alt,[14,31,10,31,17],x+.102,1.506,-4.16,.023);
    pixels(ink,[4,14,21,31,10],x-.082,1.276,-4.16,.024);
    panel('tube',x-.082,1.387,-4.16,.013,.039);
    box('plum',x,1.006,-4.122,.85,.13,.466);
    panel(ink,x,1.016,-3.881,.8,.021);
    m.cyl('slate',[x-.204,1.129,-4.01],.016,.125,{n:6});
    m.cyl(alt,[x-.204,1.195,-4.01],.044,.066,{n:8});
    for(let i=0;i<3;i++) m.cyl(i===2?alt:ink,[x+.069+i*.084,1.09,-4.045],.029,.044,{n:8});
    box('slate',x,.571,-4.192,.724,.754,.102);
    for(const s of [-1,1]) {
      panel('plum',x+s*.081,.726,-4.13,.126,.19);
      panel(alt,x+s*.081,.761,-4.12,.067,.018);
    }
    for(let j=0;j<4;j++) panel('plum',x,.349+j*.041,-4.13,.48,.022);
    box('slate',x,.202,-4.57,.92,.092,1.04);
  }

  // Cutout cityscapes in the lit shop windows. Leave the baked glass
  // visible between the towers, with two layers set back from the sill.
  function display(x,z,id,ink,shopfront) {
    const alt=ink==='lagoon' ? 'sherbet' : 'lagoon';
    const bottom=1.17;
    for (const side of [-1,1]) {
      box('plum',x+side*.68,1.8,z+.092,.069,1.33,.17);
      panel('slate',x+side*.617,1.8,z+.048,.064,1.24);
    }
    box('slate',x,1.119,z+.119,1.436,.105,.265);
    panel(ink,x,1.11,z+.257,1.32,.017);
    for(let j=0;j<6;j++) {
      const h=.199+.39*hf(id,j+83);
      panel('plum',x+(j-2.5)*.21,bottom+h/2,z+.056,.21,h);
    }
    for(let j=0;j<5;j++) {
      const u=x+(j-2)*.25, h=.106+.316*hf(id,j+95), y=bottom+h;
      panel('slate',u,bottom+h/2,z+.111,.25,h);
      if(h>.29) {
        panel('slate',u,y+.036,z+.111,.122,.072);
        panel('slate',u+.038,y+.135,z+.111,.014,.126);
        panel(alt,u+.038,y+.208,z+.123,.024,.024);
      }
      for(let k=0;k<3;k++) {
        if(hf(id+13*j,107+k)<.34 || h<.079+k*.077) continue;
        panel(k===0 ? ink : alt,u+(k%2 ? .043 : -.043),y-.053-k*.077,z+.121,.105,.021);
      }
    }
    // A different part of the game across each bay of a shop.
    const side=id%2 ? 1 : -1;
    if(shopfront==='SODA') {
      pixels(alt,[3,2,31,17,17,10,14],x+side*.298,2.038,z+.066,.048);
    } else if(shopfront==='TOKENS') {
      pixels(ink,[14,17,21,21,21,17,14],x+side*.312,2.038,z+.066,.048);
    } else if(id%3===0) {
      const u=x+side*.279;
      for(let j=-4;j<=4;j++)
        panel(ink,u,2.016+j*.045,z+.064,.408*Math.sqrt(1-j*j/21),j>0 ? .045 : .035+j*.005);
    } else {
      pixels(alt,id%3===1 ? [14,31,10,31,17] : [4,14,21,31,10],x+side*.307,2.011,z+.066,.049);
      for(let k=0;k<3;k++)
        panel(ink,x-side*(.09+k*.14),2.015,z+.068,.068,.026);
    }
    for(let j=0;j<7;j++)
      panel('tube',x+.51*(j%2 ? 1 : -1)*(.2+.8*hf(id,125+j)),2.23+.11*hf(id,136+j),z+.068,.016,.016);
  }

  box('slate',(X0+X1)/2,.065,-11.16,X1-X0,.2,10.04);
  box('slate',(X0+X1)/2,4,-23,X1-X0,8,.2);
  let end;
  for (const b of layout(2,THEMES[2])) {
    const {cx,w,bi,zf,x0,shop,door}=b, left=cx-w/2, gap=left-end;
    if (gap>.8) {
      const mid=left-gap/2;
      for (let i=0;i<3;i++) {
        const z=-7.2-1.86*i;
        for(const s of [-1,1]) box('plum',mid+s*(gap/2-.069),1.79,z,.156,3.3,.29);
        box('slate',mid,3.34,z,gap,.19,.36);
        panel(i%2?'sherbet':'lagoon',mid,3.32,z+.19,gap-.24,.043);
        box('plum',mid,.175,z,gap,.016,.14);
      }
      for (let j=0;j<=6;j++) panel('slate',mid+(j/6-.5)*gap,1.143,-10.68,.047,1.99);
      for(const y of [.66,1.94]) panel('slate',mid,y,-10.67,gap,.061);
    }
    end=cx+w/2;
    if(cx<-17 || cx>92) continue;
    const bay=freeBay(b,44);
    if(hf(bi,43)>.55 && bay>=0) cabinet(x0+(bay+.5)*BAY,bi);
    const ink=bi%2?'sherbet':'lagoon';
    const word=shop>=0 ? 'TOKENS' : bi===13 ? 'SODA' : bi%3===0 ? 'TURBO' : 'ARCADE';
    for(let j=0;j<b.n;j++) {
      if(j===door || (shop>=0 && (j===shop || j===shop+1))) continue;
      const x=x0+(j+.5)*BAY;
      display(x,zf,bi*5+j,ink,word);
      // Louvred vents under the windows. Skip the cabinet's service bay.
      if(j!==bay && (bi+j)%2===0) {
        box('plum',x,.554,zf+.153,1.051,.446,.078);
        panel('slate',x,.554,zf+.201,.97,.372);
        for(let i=-2;i<=2;i++) panel('plum',x,.554+i*.064,zf+.211,.914,.028);
      }
    }
    if (door>=0) {
      const x=x0+(door+.5)*BAY;
      box('plum',x,1.35,zf+.219,1.44,2.36,.062);
      for(const s of [-1,1]) {
        box('slate',x+.32*s,1.39,zf+.27,.592,2.17,.055);
        panel(ink,x+.661*s,1.38,zf+.269,.029,2.18);
        panel('plum',x+.32*s,1.772,zf+.301,.494,1.18);
        for(const y of [1.393,1.442]) panel(ink,x+.32*s,y,zf+.312,.485,.019);
        // Matched slashes of smoked film above the push bars.
        for(const [offset,width] of [[0,.082],[.121,.027]]) {
          const u=x+.32*s+offset, z=zf+.313;
          m.quad('slate',[u-.217,1.65,z],[u-.217+width,1.65,z],
            [u+.076+width,2.26,z],[u+.076,2.26,z],[0,0,1],[0,0],[1,0],[1,1],[0,1]);
        }
        panel('plum',x+.32*s,.58,zf+.302,.494,.315);
        box('tube',x+.079*s,1.224,zf+.336,.028,.307,.048);
      }
      box('slate',x,.221,zf+.357,1.57,.11,.66);
    }
    if (shop>=0) {
      const x=x0+(shop+1)*BAY;
      marquee(x,zf,3.67,'TOKENS',ink);
      box('slate',x,1.367,zf+.297,3.43,2.428,.16);
      for(const side of [-1,1]) {
        const u=x+side*.794;
        box('plum',u,1.556,zf+.42,1.484,1.56,.052);
        for(let j=-3;j<=3;j++) panel('slate',u+j*.175,1.675,zf+.468,.03,1.22);
        panel(ink,u,2.192,zf+.481,1.41,.037);
        pixels('tube',[4,14,31,14,17],u,1.71,zf+.487,.098);
        box('slate',u,1.153,zf+.501,.82,.22,.065);
        panel('tube',u,1.163,zf+.548,.419,.052);
      }
      box('plum',x,.976,zf+.569,3.521,.149,.43);
      panel(ink,x,.955,zf+.796,3.428,.025);
    } else if (door>=0 && (bi===7 || bi===9 || bi===14)) {
      canopy(x0+(door+.5)*BAY,zf,ink);
    } else if (door>=0 || w>5) {
      marquee(cx,zf,Math.min(5.05,w-.33),word,ink);
    }
  }
  for(const g of m.groups.values()) g.uv.length=0;
});

// Factory Roof. Extend the deck through the service passages and hang
// pipe bridges between the buildings. Keep the fighting lane clear.
writeProp('gantries', m => {
  const box = (mat,x,y,z,w,h,d) => m.box(mat,[x,y,z],[w,h,d]);
  const bar = (mat,x,y,z,w,h) => {
    m.quad(mat,[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],
      [0,0,1],[0,0],[1,0],[1,1],[0,1]);
  };
  // Rolled rim, spokes and a spindle on the lower return pipe. The
  // reverse face sits against the wall and is never in the camera.
  function handwheel(x,z) {
    const point = (a,r,d) => [x+r*Math.cos(a),.65+r*Math.sin(a),z+d];
    const face = (mat,a,b,c,d) => m.quad(mat,a,b,c,d,[0,0,1],[0,0],[1,0],[1,1],[0,1]);
    m.cyl('iron',[x,.65,z-.126],.092,.30,{axis:'z',n:10});
    m.cyl('brass',[x,.65,z+.038],.055,.042,{axis:'z',n:6});
    for (let i=0;i<20;i++) {
      const a=i*Math.PI/10, b=(i+1)*Math.PI/10;
      face('oxide',point(a,.29,0),point(a,.356,0),point(b,.356,0),point(b,.29,0));
      face('brass',point(a,.329,.004),point(a,.345,.004),point(b,.345,.004),point(b,.329,.004));
      if (i%4===0) face('oxide',point(a-.26,.07,-.009),point(a-.07,.30,-.009),
        point(a+.07,.30,-.009),point(a+.26,.07,-.009));
    }
  }
  // Enamel number plates above each hatch. A split stencil keeps
  // adjacent bays distinct even when the far light blows out the doors.
  function bayPlate(x,z,id) {
    box('slate',x,2.17,z,.94,.386,.042);
    const digits = [0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
    for (const sign of [-1,1]) {
      const u = x+sign*.118, mask = digits[sign<0 ? Math.floor(id/10)%10 : id%10];
      for (const [bit,h] of [[0,1],[6,0],[3,-1]])
        if (mask & (1<<bit)) bar('tube',u,2.17+.14*h,z+.024,.136,.032);
      for (const [bit,side,h] of [[1,1,1],[2,1,-1],[4,-1,-1],[5,-1,1]])
        if (mask & (1<<bit)) bar('tube',u+side*.085,2.17+.069*h,z+.024,.032,.106);
      for (let j=0;j<2;j++) bar('brass',x+sign*(.34+j*.062),2.17,z+.024,.033,.255);
    }
  }
  box('slate',(X0+X1)/2,.065,-11.16,X1-X0,.2,10.04);
  box('slate',(X0+X1)/2,4,-23,X1-X0,8,.2);
  let end;
  for (const b of layout(3,THEMES[3])) {
    const {cx,w,bi,zf,x0} = b, left=cx-w/2, gap=left-end;
    if (gap>.85) {
      const mid=left-gap/2, h=3.17+.77*hf(bi,45);
      // Grate over the service trench, with a striped toe board at its far edge.
      for (let i=0;i<8;i++)
        box('iron',mid,.177,-6.19-i*.116,gap-.08,.018,.061);
      box('slate',mid,.29,-7.01,gap,.24,.086);
      for (let x=end+.06;x<left-.28;x+=.46)
        m.quad('brass',[x,.21,-6.957],[x+.16,.21,-6.957],[x+.28,.37,-6.957],[x+.12,.37,-6.957],
          [0,0,1],[0,0],[1,0],[1,1],[0,1]);
      // A second row of risers is visible through the railings.
      for (let i=0;i<Math.ceil(gap/1.65);i++) {
        const x=end+.48+i*1.65, z=-10.4-hf(i,bi)*1.8;
        m.cyl(i%2 ? 'slate' : 'oxide',[x,2.85,z],.37,5.6,{n:10,caps:false});
        for(const y of [.51,2.44,4.85]) m.cyl('slate',[x,y,z],.415,.105,{n:10});
      }
      box('slate',mid,h,-7.83,gap+.28,.29,1.49);
      for (const y of [h+.42,h+.84])
        m.cyl(y>h+.5?'oxide':'slate',[mid,y,-7.89],.185,gap+.3,{axis:'x',n:8,caps:false});
      for(const y of [.69,1.24,h+1.02]) box('brass',mid,y,-7.03,gap+.18,.049,.06);
      const posts=Math.ceil(gap/1.17);
      for(let i=0;i<=posts;i++) {
        const x=end+i*gap/posts;
        box('slate',x,.71,-7.08,.076,1.14,.1);
        box('slate',x,h+.58,-7.16,.066,.99,.082);
      }
      box('slate',mid,h-.21,-7.47,.83,.14,.4);
      bar('tube',mid,h-.22,-7.258,.67,.056);
    }
    end=cx+w/2;
    if (cx<-16 || cx>92) continue;
    // Flanges and stand-off brackets around the two wall mains.
    for(const side of [-1,1]) {
      const x=cx+side*(w/2-.45);
      for (const [y,r] of [[.65,.16],[2.75,.113]]) {
        m.cyl('oxide',[x,y,zf+.35],r,.105,{axis:'x',n:10});
        box('slate',x,y,zf+.19,.09,.15,.39);
      }
    }
    // Fit one wheel per run away from the stairs and electrical cabinets.
    const cabinet = hf(bi,51)>.5 ? freeBay(b,52) : -1;
    for (let j=0;j<b.n;j++) {
      if (j===b.door || j===cabinet) continue;
      handwheel(x0+(j+.5)*BAY,zf+.68);
      break;
    }
    // Frame the existing maintenance hatches in a hood with a strip light.
    if(b.door>=0) {
      const x=x0+(b.door+.5)*BAY;
      // The return pipe runs below the threshold. Bring three treads
      // down to the service deck without reaching the playable lane.
      for (let i=0;i<3;i++) {
        const z=zf+(i===0 ? .41 : .62+i*.4), y=.82-i*.216;
        box('slate',x,(y+.16)/2,z,1.44-i*.013,y-.16,i===0 ? .82 : .425);
        box('iron',x,y,z,1.50,.042,i===0 ? .86 : .46);
        bar('brass',x,y-.026,z+(i===0 ? .439 : .239),1.41,.033);
      }
      for(const side of [-1,1]) box('slate',x+.674*side,1.31,zf+.29,.087,2.34,.37);
      box('oxide',x,2.49,zf+.56,1.72,.115,1.02);
      bar('tube',x,2.427,zf+1.016,1.46,.047);
      bayPlate(x,zf+.216,bi+1);
      if (bi%3 === 0) {
        // Red access panel with a narrow inspection window.
        bar('oxide',x,1.409,zf+.189,1.18,1.084);
        bar('slate',x,1.68,zf+.2,.79,.333);
        for (let i=-2;i<=2;i++) bar('brass',x+i*.139,1.68,zf+.211,.112,.244);
      } else {
        for (let i=0;i<5;i++) bar('slate',x,1.556+i*.08,zf+.197,.86,.047);
      }
    }
    // Match the round amber pilot lamps on the existing switch boxes.
    if (hf(bi,51)>.5) {
      const bay=freeBay(b,52), x=bay<0 ? cx : x0+(bay+.5)*BAY;
      m.cyl('slate',[x,1.07,-4.235],.23,.066,{axis:'z',n:16});
      for(let i=-2;i<=2;i++) bar('slate',x,1.07+i*.072,-4.178,.4*Math.sqrt(1-(i*.36)**2),.031);
      bar('slate',x,.55,-4.238,.83,.4);
      for(let i=0;i<5;i++) bar('oxide',x,.408+i*.069,-4.223,.73,.026);
    }
  }
  for (const g of m.groups.values()) g.uv.length=0;
});

function crate(m) {
  // Recessed vertical planks behind a frame. Rotate the front and back
  // braces in place so their wood grain follows the length of the board.
  for(let i=-2;i<=2;i++) m.box('wood',[i*.16,0,0],[.153,.722,.79],{uv:.82});
  for(const s of [-1,1]) {
    m.box('wood_dark',[0,.399*s,0],[.9,.102,.9],{uv:.76});
    for(const z of [-.391,.391]) m.box('wood_dark',[s*.391,0,z],[.111,.713,.111],{uv:.72});
    for(const y of [-.21,0,.21]) m.box('wood',[.402*s,y,0],[.027,.201,.677],{uv:.75});
    const g=m.g('wood_dark'), start=g.pos.length;
    m.box('wood_dark',[0,0,s*.418],[.94,.124,.054],{uv:.88});
    for(let i=start;i<g.pos.length;i+=3) for(const a of [g.pos,g.nrm]) {
      const x=a[i], y=a[i+1];
      a[i]=(x-s*y)*Math.SQRT1_2;
      a[i+1]=(s*x+y)*Math.SQRT1_2;
    }
    for(const x of [-.31,.31]) {
      m.box('steel',[x,.45*s,0],[.049,.009,.901],{uv:.4});
      for(const z of [-.452,.452])
        m.box('steel',[x,.399*s,z],[.049,.111,.01],{uv:.4});
      m.cyl('steel',[x,x*s,.449*s],.019,.009,{axis:'z',n:6});
    }
  }
}

function barrel(m) {
  // Folded chimes and two swaged ribs. The roof set piece rolls on
  // the outer radius of these ribs (0.355 m in level.c).
  const ring = (mat,y0,r0,y1,r1) => m.cyl(mat,[0,(y0+y1)/2,0],r0,y1-y0,{r1,n:24,uv:1.2,caps:false});
  for(const [a,b] of [[-.457,-.26],[-.18,.18],[.26,.457]]) ring('steel_blue',a,.33,b,.33);
  for(const y of [-.22,.22]) {
    ring('steel_blue',y-.04,.33,y-.016,.355);
    ring('steel',y-.016,.355,y+.016,.355);
    ring('steel_blue',y+.016,.355,y+.04,.33);
  }
  for(const s of [-1,1]) {
    m.cyl('steel_dark',[0,s*.459,0],.332,.014,{n:24,uv:.8});
    ring('steel',s*.471-.019,.343,s*.471+.019,.343);
    // Sloped metal return from the lip to the inset end plate.
    ring('steel',s*.49,.343,s*.463,.311);
    ring('steel',s*.452,.343,s*.441,.33);
    ring('steel',s*.369,.333,s*.391,.333);
  }
  for(const [x,r] of [[-.192,.061],[.211,.036]]) {
    m.cyl('steel',[x,.479,.056],r,.032,{n:12,uv:.38});
    m.cyl('steel_dark',[x,.498,.056],r*.74,.016,{n:6,uv:.4});
  }
  // Twin upright arrows on a curved shipping label.
  const patch=(mat,a,b,lo,hi,r) => {
    const p=(u,y)=>[r*Math.sin(u),y,r*Math.cos(u)], mid=(a+b)/2;
    m.quad(mat,p(a,lo),p(b,lo),p(b,hi),p(a,hi),[Math.sin(mid),0,Math.cos(mid)],[0,0],[.12,0],[.12,.12],[0,.12]);
  };
  for(let i=-4;i<4;i++) patch('label',i*.11,(i+1)*.11,-.129,.129,.334);
  for(const s of [-1,1]) {
    const a=.18*s;
    patch('steel_dark',a-.051,a+.051,-.068,.031,.339);
    for(let j=0;j<4;j++) {
      const w=.131-.031*j;
      patch('steel_dark',a-w,a+w,.031+j*.016,.047+j*.016,.34);
    }
  }
  for(let j=-2;j<2;j++) patch('steel_dark',j*.157,(j+1)*.157,-.097,-.083,.339);
}

function bin(m) {
  // Taper the moulded tub above a pair of wheels and a front skid.
  const g=m.g('steel_green');
  m.box('steel_green',[0,.036,0],[.81,.94,.695],{uv:.84});
  for(let i=0;i<g.pos.length;i+=3) {
    const k=.912+.15*g.pos[i+1];
    g.pos[i]*=k;
    g.pos[i+2]*=k;
    // Tilt the side normals to follow the taper.
    if(g.nrm[i+1]===0) {
      const slope=g.nrm[i] ? .405*.15 : .3475*.15;
      g.nrm[i+1]=-slope;
      const length=Math.hypot(1,slope);
      for(let j=0;j<3;j++) g.nrm[i+j]/=length;
    }
  }
  m.box('steel_dark',[0,-.456,0],[.706,.076,.597],{uv:1});
  m.box('steel_dark',[0,-.524,.239],[.67,.092,.088],{uv:1});
  for(const s of [-1,1]) {
    m.cyl('plastic',[s*.343,-.451,-.239],.119,.079,{axis:'x',n:14,uv:.5});
    m.cyl('steel_green',[s*.386,-.451,-.239],.064,.015,{axis:'x',n:10,uv:.4});
    m.box('steel_green',[s*.303,.038,.323],[.047,.897,.061],{uv:.77});
    m.box('plastic',[s*.308,.506,-.359],[.138,.13,.117],{uv:.4});
    m.box('plastic',[s*.26,.614,0],[.078,.04,.59],{uv:.7});
  }
  m.box('steel_green',[0,.449,0],[.851,.087,.747],{uv:.81});
  m.box('plastic',[0,.54,-.02],[.86,.12,.76],{uv:1});
  m.box('plastic',[0,.528,.379],[.465,.064,.076],{uv:1});
  m.box('steel_dark',[0,.197,.343],[.394,.197,.028],{uv:.4});
  for(let j=-2;j<=2;j++) m.box('steel_green',[.068*j,.197,.361],[.035,.133,.02],{uv:.4});
}
/** a turned shape along y: profile [[y, r], ...] bottom to top, closed with caps where r > 0 at the ends */
function lathe(m, mat, prof, o = {}) {
  const n = o.n ?? 16;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [y0, r0] = prof[i], [y1, r1] = prof[i + 1];
    m.cyl(mat, [0, (y0 + y1) / 2, 0], r0, y1 - y0, { r1, n, uv: o.uv ?? 0.3, caps: false });
  }
  const [yb, rb] = prof[0], [yt, rt] = prof[prof.length - 1];
  if (rb > 0) m.cyl(mat, [0, yb - 0.0005, 0], rb, 0.001, { n, uv: o.uv ?? 0.3 });
  if (rt > 0) m.cyl(mat, [0, yt + 0.0005, 0], rt, 0.001, { n, uv: o.uv ?? 0.3 });
}
// pickups and held weapons, modelled along +y and centred on the origin (the game holds them in a hand, upright, and
// lays them on the street turned onto their side); they replace plain boxes
function bat(m) { // 0.85 m: knob, taped handle, tapering to a round barrel
  lathe(m, 'wood', [[-0.425, 0.0], [-0.42, 0.028], [-0.405, 0.03], [-0.395, 0.017], [-0.1, 0.019], [0.1, 0.03], [0.38, 0.036], [0.415, 0.03], [0.425, 0.0]], { n: 18, uv: 0.4 });
  lathe(m, 'tape', [[-0.39, 0.019], [-0.2, 0.0205]], { n: 18 });
}
function pipe(m) { // 1 m of steel pipe with a threaded coupling on each end
  m.cyl('pipe', [0, 0, 0], 0.024, 0.94, { n: 16, uv: 0.5 });
  for (const y of [-0.47, 0.47]) m.cyl('steel_dark', [0, y, 0], 0.031, 0.06, { n: 16, uv: 0.5 });
}
function knife(m) { // 0.34 m: a handle, a guard and a blade narrowing to the point
  lathe(m, 'tape', [[-0.17, 0.0], [-0.168, 0.014], [-0.06, 0.016], [-0.05, 0.0]], { n: 12 });
  m.box('steel_dark', [0, -0.045, 0], [0.06, 0.012, 0.018], { uv: 0.2 });
  m.box('blade', [0, 0.02, 0], [0.034, 0.12, 0.004], { uv: 0.2 });
  m.cyl('blade', [0, 0.125, 0], 0.017, 0.09, { r1: 0.001, n: 4, uv: 0.2 }); // the point: a thin four-sided taper
}
function comb(m) { // a 15 cm pocket comb along y: a rounded spine and 34 teeth along +x, the far half finer; 4 mm thick
  const L = 0.15, T = 0.0042;
  m.box('comb', [0, 0, 0], [0.011, L, T], { uv: 0.2 }); // the spine
  for (const y of [-L / 2, L / 2]) m.cyl('comb', [0.0005, y, 0], 0.0058, T, { axis: 'z', n: 10, uv: 0.2 }); // rounded ends
  const n = 34;
  for (let i = 0; i < n; i++) {
    const y = -L / 2 + 0.006 + (L - 0.012) * (i + 0.5) / n, fine = i >= n / 2, len = fine ? 0.017 : 0.019;
    m.box('comb', [0.0055 + len / 2, y, 0], [len, fine ? 0.0016 : 0.0022, T * 0.85], { uv: 0.2 });
  }
}
/** the riot guard's shield, in the frame of the forearm that carries it: +y up the forearm toward the hand, +z out of its
 * face, x across (-x toward the body's middle for the left arm). A 0.56 x 0.92 m steel shield curved round a 0.75 m
 * radius, a rubber edge, a tinted viewport high up, a pale band low down; behind, an arm pad and a handle. The forearm's
 * middle is the origin; the back of the shield sits 11 cm out from it (clear of the gloved fist on the handle). */
function shield(m) {
  const W = 0.56, H = 0.92, R = 0.75, T = 0.014, n = 14, cx = -0.1, cy = 0.17, z0 = 0.11;
  const amax = W / 2 / R;
  const P = (a, y, d) => [cx + (R + d) * Math.sin(a), cy + y, z0 + (R + d) * Math.cos(a) - R]; // d: out from the back skin
  const N = (a, k = 1) => [k * Math.sin(a), 0, k * Math.cos(a)];
  // a strip of the curved surface between heights y0..y1, out at d, facing k (1 out, -1 in), angles a0..a1
  const strip = (mat, y0, y1, d, k, a0 = -amax, a1 = amax, segs = n) => {
    for (let i = 0; i < segs; i++) {
      const u0 = a0 + (a1 - a0) * i / segs, u1 = a0 + (a1 - a0) * (i + 1) / segs;
      m.quad(mat, P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d), N((u0 + u1) / 2, k),
        [u0 * R, -y0], [u1 * R, -y0], [u1 * R, -y1], [u0 * R, -y1], [N(u0, k), N(u1, k), N(u1, k), N(u0, k)]);
    }
  };
  strip('shield_paint', -H / 2, H / 2, T, 1); // the face
  strip('shield_paint', -H / 2, H / 2, 0, -1); // the back
  // top and bottom edges of the plate
  for (const [y, ny] of [[H / 2, 1], [-H / 2, -1]]) for (let i = 0; i < n; i++) {
    const u0 = -amax + 2 * amax * i / n, u1 = -amax + 2 * amax * (i + 1) / n;
    m.quad('shield_paint', P(u0, y, 0), P(u1, y, 0), P(u1, y, T), P(u0, y, T), [0, ny, 0], [0, 0], [0.02, 0], [0.02, 0.01], [0, 0.01]);
  }
  // the rubber edge: a band round the face (proud by 3 mm, 22 mm wide) and a tube up each side
  const eb = 0.022, ea = eb / R;
  strip('shield_rubber', H / 2 - eb, H / 2 + 0.004, T + 0.003, 1);
  strip('shield_rubber', -H / 2 - 0.004, -H / 2 + eb, T + 0.003, 1);
  for (const sg of [-1, 1]) {
    strip('shield_rubber', -H / 2 + eb, H / 2 - eb, T + 0.003, 1, sg > 0 ? amax - ea : -amax, sg > 0 ? amax : -amax + ea, 1);
    const e = P(sg * amax, 0, T / 2);
    m.cyl('shield_rubber', e, 0.011, H + 0.008, { n: 8, uv: 0.3 });
  }
  // the viewport (tinted glass, framed in rubber) and the pale band
  const va = 0.15 / R;
  strip('shield_rubber', 0.205, 0.335, T + 0.002, 1, -va - 0.012 / R, va + 0.012 / R, 6);
  strip('shield_glass', 0.215, 0.325, T + 0.004, 1, -va, va, 6);
  strip('shield_band', -0.27, -0.2, T + 0.001, 1, -amax + ea, amax - ea);
  // behind: the padded forearm brace across the back and the handle where the hand closes (toward the top)
  m.box('shield_rubber', [0, -0.02, 0.0755], [0.1, 0.06, 0.07], { uv: 0.3 });
  m.box('shield_rubber', [0, 0.11, 0.065], [0.035, 0.03, 0.091], { uv: 0.3 });
  m.box('shield_rubber', [0, 0.27, 0.065], [0.035, 0.03, 0.091], { uv: 0.3 });
  m.cyl('shield_rubber', [0, 0.19, 0.02], 0.016, 0.17, { n: 10, uv: 0.3 });
}
function baton(m) { // a riot guard's 60 cm straight baton: a ribbed rubber grip with a knob, a smooth tapering shaft
  lathe(m, 'baton', [[-0.3, 0.0], [-0.297, 0.019], [-0.288, 0.021], [-0.278, 0.016], [-0.12, 0.017], [0.27, 0.0155], [0.293, 0.013], [0.3, 0.0]], { n: 16, uv: 0.3 });
  for (let i = 0; i < 7; i++) lathe(m, 'baton_grip', [[-0.262 + i * 0.02, 0.0172], [-0.255 + i * 0.02, 0.0185], [-0.248 + i * 0.02, 0.0172]], { n: 16 });
}
function coin(m) { // a fat coin standing up, its face to the street: rim, face and a raised centre
  m.cyl('gold', [0, 0, 0], 0.1, 0.018, { axis: 'z', n: 28, uv: 0.3 });
  m.cyl('gold_dark', [0, 0, 0], 0.104, 0.012, { axis: 'z', n: 28, uv: 0.3, caps: false });
  m.cyl('gold', [0, 0, 0], 0.055, 0.024, { axis: 'z', n: 20, uv: 0.3 });
}
function apple(m) { // a round apple with a dimple, a stem and a leaf
  const prof = [];
  for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12; prof.push([Math.sin(a) * 0.12 - (i === 12 ? 0.015 : 0), Math.max(0.0, Math.cos(a) * 0.13 * (1 - 0.08 * Math.sin(a)))]); }
  lathe(m, 'apple', prof, { n: 20 });
  m.cyl('wood_dark', [0, 0.13, 0], 0.007, 0.06, { r1: 0.005, n: 6, uv: 0.2 });
  m.box('leaf', [0.03, 0.14, 0], [0.05, 0.004, 0.025], { uv: 0.2 });
}
function bottle(m) { // 0.28 m green glass bottle with a paper label
  lathe(m, 'glass_green', [[-0.14, 0.0], [-0.138, 0.034], [-0.13, 0.036], [0.03, 0.036], [0.07, 0.022], [0.09, 0.014], [0.13, 0.013], [0.14, 0.0]], { n: 16 });
  lathe(m, 'label', [[-0.08, 0.0372], [0.0, 0.0372]], { n: 16 });
}
/** a soft round shadow under every actor (multiplied onto the ground) */
function blobMesh() {
  const glb = new Glb();
  const mat = glb.pbr('blob', TEX, null, { alphaMode: 'BLEND' });
  glb.materials[mat].pbrMetallicRoughness.baseColorTexture = { index: glb.tex(join(TEX, 'decal_blob.png')) };
  glb.materials[mat].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];
  glb.materials[mat].pbrMetallicRoughness.metallicFactor = 0; glb.materials[mat].pbrMetallicRoughness.roughnessFactor = 1;
  glb.materials[mat].extensions = undefined;
  const g = { pos: [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], nrm: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 1, 1, 1, 1, 0, 0, 0], idx: [0, 1, 2, 0, 2, 3] };
  glb.sceneNodes.push(glb.node({ name: 'Blob', mesh: glb.mesh('blob', g, mat) }));
  glb.write(join(OUT, 'blob.glb'));
  console.log('blob');
}

/** puddles: one glb per wet stage, every puddle a quad cut from the 8-shape atlas (make-textures puddles), turned,
 * stretched and flipped from a seeded random stream (the same every build), placed where water collects: strips along the
 * kerb by the drain grates, a splash under every drain pipe, pools in low spots of the road (more of them towards the
 * gutters, where the road's camber sends the water) and clusters of small splashes. No two puddles overlap: every
 * candidate is an oriented box (the shape's footprint plus a gap) tested against the ones already placed, and one
 * that touches another is dropped (stacked alpha drew dark blotches). Alpha blended over the street, glossy. */
function puddles(stage, count) {
  let st = (0x9e3779b9 ^ (stage * 7919 + 13)) >>> 0;
  const rnd = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = (a, b) => a + (b - a) * rnd();
  const P = []; // [x, y, z, halfX, halfZ, rot, kind, flip]
  const GAP = 0.35; // metres of dry street between two puddles at least
  // separating axis test of two oriented rectangles in the street plane (each grown by half the gap)
  const overlaps = (A, B) => {
    const ax = [[Math.cos(A[5]), Math.sin(A[5])], [-Math.sin(A[5]), Math.cos(A[5])]];
    const bx = [[Math.cos(B[5]), Math.sin(B[5])], [-Math.sin(B[5]), Math.cos(B[5])]];
    const ah = [A[3] + GAP / 2, A[4] + GAP / 2], bh = [B[3] + GAP / 2, B[4] + GAP / 2];
    const d = [B[0] - A[0], B[2] - A[2]];
    for (const n of [...ax, ...bx]) {
      const pa = ah[0] * Math.abs(n[0] * ax[0][0] + n[1] * ax[0][1]) + ah[1] * Math.abs(n[0] * ax[1][0] + n[1] * ax[1][1]);
      const pb = bh[0] * Math.abs(n[0] * bx[0][0] + n[1] * bx[0][1]) + bh[1] * Math.abs(n[0] * bx[1][0] + n[1] * bx[1][1]);
      if (Math.abs(d[0] * n[0] + d[1] * n[1]) > pa + pb) return false;
    }
    return true;
  };
  const add = (x, y, z, hx, hz, rot, kind) => {
    const c = [x, y, z, hx, hz, rot, kind, rnd() < 0.5];
    // the texture's shapes stay inside 90% of their cell: test that footprint
    const f = [x, y, z, hx * 0.9, hz * 0.9, rot];
    if (P.some((q) => q[1] === y && overlaps([q[0], q[1], q[2], q[3] * 0.9, q[4] * 0.9, q[5]], f))) return false;
    P.push(c);
    return true;
  };
  const LO = -10, HI = 80; // the part of the street a stage plays on
  // the kerb: drain grates (same spacing as street()) and drain pipes (the same building walk)
  for (let x = X0 + 2; x < X1; x += 9 + hf(x, 3) * 5) if (x > LO && x < HI && rnd() < 0.7) add(x + r(-1.2, 1.2), 0, r(-3.12, -2.95), r(0.9, 1.8), r(0.18, 0.32), r(-0.06, 0.06), rnd() < 0.6 ? 3 : 4);
  for (const B of layout(stage, THEMES[stage])) {
    if (B.pipe >= 0) {
      const px = B.x0 + B.pipe * BAY;
      if (px > LO && px < HI) {
        add(px + r(-0.2, 0.2), 0.172, r(-5.95, -5.6), r(0.25, 0.45), r(0.2, 0.35), r(0, 6.28), 6 + (rnd() < 0.5 ? 1 : 0));
        add(px + r(-0.6, 0.6), 0, r(-3.1, -2.98), r(1.0, 1.6), r(0.16, 0.28), r(-0.05, 0.05), 3);
      }
    }
  }
  // low spots in the road: the water runs to the kerb gutter, pools sit in dips mid road; small splash clusters near a pool. Up to 6 tries each to find dry street.
  const kinds = [0, 1, 2, 5];
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 6; tries++) {
      const g = rnd(), z = g < 0.5 ? r(-2.6, -1.6) : r(-1.4, 0.4); // the kerb gutter, or dips in the far half of the road (the near half mirrors the lamps behind the camera as a hot spot at the bottom of the picture; the near gutter lies under the bottom of the picture, where the street lamps mirror: a cut-off dark shape with a hot spot)
      const x = r(LO, HI), s = r(0.45, 1.4) * (g < 0.5 ? 1 : 0.8), asp = r(0.5, 1.5), rot = r(0, 6.28);
      if (!add(x, 0, z, s * asp, s / asp, rot, kinds[Math.floor(rnd() * 4)])) continue;
      if (rnd() < 0.3) add(x + r(-1.8, 1.8), 0, Math.min(z + r(-0.9, 0.9), 0.6), r(0.25, 0.55), r(0.25, 0.55), r(0, 6.28), 6 + (rnd() < 0.5 ? 1 : 0));
      break;
    }
  }
  const pos = [], nrm = [], uv = [], idx = [];
  P.forEach(([x, y, z, hx, hz, rot, k, flip], n) => {
    const c = Math.cos(rot), sn = Math.sin(rot), base = pos.length / 3, yy = y + 0.02 + n * 0.0004; // clear of the street in the depth buffer (4 mm fought it at 10 m)
    const u0 = (k % 4) / 4, v0 = Math.floor(k / 4) / 2;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = a * hx, lz = b * hz;
      pos.push(x + lx * c - lz * sn, yy, z + lx * sn + lz * c);
      nrm.push(0, 1, 0);
      const fu = flip ? 1 - (a + 1) / 2 : (a + 1) / 2;
      uv.push(u0 + fu * 0.25, v0 + (b + 1) / 2 * 0.5);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  });
  const glb = new Glb();
  const mat = glb.pbr('puddle', TEX, null, { alphaMode: 'BLEND' });
  const pm = glb.materials[mat].pbrMetallicRoughness;
  pm.baseColorTexture = { index: glb.tex(join(TEX, 'puddles.png')) };
  pm.baseColorFactor = [1, 1, 1, 1]; pm.metallicFactor = 0; pm.roughnessFactor = 0.12;
  glb.materials[mat].extensions = undefined;
  glb.sceneNodes.push(glb.node({ name: 'Puddles', mesh: glb.mesh('puddles', { pos, nrm, uv, idx }, mat) }));
  glb.write(join(OUT, `puddles${stage}.glb`));
  console.log('puddles', stage, P.length);
}

for (let i = 0; i < 4; i++) writeStage(i);
puddles(0, 22); puddles(1, 55); puddles(3, 10);
writeProp('crate', crate); writeProp('barrel', barrel); writeProp('bin', bin);
for (const [n, fn] of [['bat', bat], ['pipe', pipe], ['knife', knife], ['coin', coin], ['apple', apple], ['bottle', bottle], ['comb', comb], ['shield', shield], ['baton', baton]]) writeProp(n, fn);
blobMesh();

// ── the jukebox in the docks boss arena (Arthur thumps it): base on the floor at the origin, facing +Z. Its glow tubes,
// window and buttons are their own materials (juke_glow, juke_window, juke_button) so the game can light them.
DEFS.chrome = { set: 'paint_metal', tint: [0.86, 0.86, 0.88], rough: 0.28, metal: 1 };
DEFS.juke_wood = { set: 'wood', tint: [0.42, 0.2, 0.12] };
DEFS.juke_red = { set: 'paint_metal', tint: [0.55, 0.06, 0.05], rough: 0.45 };
DEFS.juke_glow = { set: null, tint: [0.9, 0.5, 0.25], rough: 0.3, emissive: [0.6, 0.25, 0.08] };
DEFS.juke_window = { set: null, tint: [0.12, 0.1, 0.08], rough: 0.15, emissive: [0.25, 0.18, 0.1] };
DEFS.juke_button = { set: null, tint: [0.9, 0.85, 0.7], rough: 0.4, emissive: [0.3, 0.25, 0.15] };
function jukebox(m) {
  const W = 0.92, D = 0.56, Hb = 0.98, R = W / 2;
  m.box({ all: 'juke_wood', front: 'juke_red' }, [0, Hb / 2 + 0.06, 0], [W, Hb, D], { uv: 1 });
  m.cyl('juke_wood', [0, Hb + 0.06, 0], R, D, { axis: 'z', n: 32, uv: 1 }); // the arched top
  m.cyl('chrome', [0, Hb + 0.06, 0.005], R + 0.025, D - 0.06, { axis: 'z', n: 32, uv: 1, caps: false }); // a chrome band round the arch
  // glow tubes: up both front corners and round the arch, a little proud of the face
  for (const sx of [-1, 1]) m.cyl('juke_glow', [sx * (R - 0.05), 0.55, D / 2 + 0.02], 0.035, 0.9, { n: 12, uv: 1 });
  for (let i = 0; i < 20; i++) {
    const a0 = (i / 20) * Math.PI, a1 = ((i + 1) / 20) * Math.PI, rr = R - 0.05, cy = Hb + 0.06;
    const p0 = [Math.cos(a0) * rr, cy + Math.sin(a0) * rr], p1 = [Math.cos(a1) * rr, cy + Math.sin(a1) * rr];
    m.box('juke_glow', [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, D / 2 + 0.02], [Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.01, 0.06, 0.06], { uv: 1 });
  }
  // the window over the record and the selector, chrome framed; a row of buttons; the speaker grille with slats
  m.box('juke_window', [0, 1.02, D / 2 + 0.01], [0.6, 0.42, 0.02], { uv: 1 });
  m.box('chrome', [0, 1.245, D / 2 + 0.012], [0.66, 0.03, 0.03], { uv: 1 }); m.box('chrome', [0, 0.795, D / 2 + 0.012], [0.66, 0.03, 0.03], { uv: 1 });
  for (const sx of [-1, 1]) m.box('chrome', [sx * 0.315, 1.02, D / 2 + 0.012], [0.03, 0.48, 0.03], { uv: 1 });
  for (let i = 0; i < 8; i++) m.box('juke_button', [-0.245 + i * 0.07, 0.72, D / 2 + 0.02], [0.05, 0.035, 0.03], { uv: 1 });
  m.box('steel_dark', [0, 0.38, D / 2 + 0.008], [0.62, 0.5, 0.02], { uv: 1 });
  for (let i = 0; i < 9; i++) m.box('chrome', [0, 0.17 + i * 0.052, D / 2 + 0.02], [0.6, 0.012, 0.012], { uv: 1 });
  m.box('chrome', [0, 0.03, 0], [W + 0.04, 0.06, D + 0.04], { uv: 1 }); // the plinth
}
{
  const glb = new Glb(), M = new Mats(glb), m = new Mesher();
  jukebox(m);
  const mi = {};
  for (const k of m.groups.keys()) mi[k] = M.get(k);
  glb.sceneNodes.push(glb.node({ name: 'jukebox', mesh: glb.mesh('jukebox', m.prims(mi)) }));
  glb.write(join(OUT, 'jukebox.glb'));
  console.log('jukebox');
}
