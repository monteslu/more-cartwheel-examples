// Generates the three stage backgrounds as textured glb files with PBR materials into assets/models/ (stage1..3.glb).
// Run after make-textures.mjs:   node tools/make-world.mjs [1 2 3]
// The fight happens on the plane z = 0 between x = -4.4 and 4.4; the camera looks down -z from 5 to 15 m away, so the
// floor runs toward the camera and everything else is layered behind (near dressing, mid buildings, far silhouettes)
// for depth. Animated pieces are separate named nodes the game moves: Fan* (spin about y), Blink* (aircraft lights),
// Lamp* (swaying lanterns, pivot at the top), Sign* (neon that flickers). HarbourLine (train crossing the suspension bridge).
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Glb } from './gltf-writer.mjs';
import { Mesher } from './mesher.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEX = join(ROOT, 'assets', 'textures'), OUT = join(ROOT, 'assets', 'models');
const hf = (i, salt) => { let h = (Math.imul(i + 1, 2654435761) ^ Math.imul(salt + 7, 40503)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15; return (h & 0xffff) / 65535; };
const PI = Math.PI;

const DEFS = {
  carriage: { set:null, tint:[.055,.043,.036], emissive:[.56,.27,.11] },
  drum_skin: { set:null, tint:[.84,.65,.41], rough:.89 },
  brass: { set: 'lacquer', tint: [.9,.53,.17], rough: .36, metal: .64 },
  petal: { set:null, tint:[.95,.29,.31], rough:.86 },
  petal_light: { set:null, tint:[1,.75,.65], rough:.87 },
  petal_dark: { set:null, tint:[.41,.033,.063], rough:.9 },
  roof_deck: { set: 'roof_deck' }, roof_tar: { set: 'roof_tar' }, concrete: { set: 'concrete' }, concrete_dark: { set: 'concrete', tint: [0.6, 0.6, 0.62] },
  facade_dusk: { set: 'facade_dusk', emissive: [1.3, 1.3, 1.3] }, facade_office: { set: 'facade_office', emissive: [1.2, 1.2, 1.2] },
  facade_tower: { set: 'facade_tower', emissive: [1.3, 1.3, 1.3] },
  facade_far: { set: 'facade_office', emissive: [0.8, 0.8, 0.8], tint: [0.45, 0.45, 0.55] }, facade_far2: { set: 'facade_dusk', emissive: [0.8, 0.8, 0.8], tint: [0.5, 0.45, 0.48] },
  ground_wet: { set: 'ground_wet' }, brick: { set: 'wall_brick' }, brick_dark: { set: 'wall_brick_dark' },
  facade_alley: { set: 'facade_alley', emissive: [1.2, 1.2, 1.2] }, facade_neon: { set: 'facade_neon', emissive: [1.6, 1.6, 1.6] },
  metal: { set: 'wall_metal' }, plate: { set: 'wall_plate' },
  steel: { set: 'paint_metal', tint: [0.32, 0.33, 0.36], rough: 0.7 }, steel_dark: { set: 'paint_metal', tint: [0.1, 0.1, 0.12] },
  steel_red: { set: 'paint_metal', tint: [0.55, 0.1, 0.07] }, steel_green: { set: 'paint_metal', tint: [0.12, 0.32, 0.2] }, steel_blue: { set: 'paint_metal', tint: [0.12, 0.2, 0.42] },
  wood: { set: 'wood' }, wood_dark: { set: 'wood', tint: [0.45, 0.38, 0.34] }, deck: { set: 'deck' }, blossom_court: {set:'blossom_court'}, stone_moss: { set: 'stone', tint: [0.75, 0.8, 0.7] },
  plaster_white: { set: 'plaster_white' }, roof_tiles: { set: 'roof_tiles' }, shoji: { set: 'shoji', emissive: [0.76, 0.42, 0.2] },
  lacquer_red: { set: 'lacquer', tint: [0.42, 0.05, 0.03], rough: 0.35, metal: 0 }, lacquer_black: { set: 'lacquer', tint: [0.04, 0.035, 0.03], rough: 0.3, metal: 0 },
  bark: { set: 'bark' }, leaves_pink: { set: 'leaves', tint: [0.95, 0.62, 0.72] }, leaves_green: { set: 'leaves', tint: [0.2, 0.32, 0.14] }, leaves_dark: { set: 'leaves', tint: [0.12, 0.2, 0.1] },
  rock: { set: 'rock' }, mountain: { set: 'rock', tint: [.11,.19,.31], emissive: [.015,.048,.105] }, mountain_far: { set: 'rock', tint: [.25,.32,.48], emissive: [.088,.082,.14] },
  bag: { set: 'paint_metal', tint: [0.02, 0.02, 0.025], rough: 0.25, metal: 0 },
  bulb: { set: null, emissive: [9, 6.5, 3.6] }, bulb_warm: { set: null, emissive: [6, 3.6, 1.6] }, red_light: { set: null, emissive: [12, 0.6, 0.4] },
  neon_pink: { set: null, emissive: [5, 0.7, 2.6] }, neon_cyan: { set: null, emissive: [0.5, 3.6, 4.8] }, neon_amber: { set: null, emissive: [5, 2.8, 0.5] }, neon_violet: { set: null, emissive: [2.2, 0.7, 5] },
  lantern_red: { set: null, tint: [0.6, 0.08, 0.05], emissive: [3.2, 0.7, 0.25] }, paper_lamp: { set: null, tint: [0.9, 0.8, 0.6], emissive: [3.2, 2.0, 0.9] },
  skyline_poster: { set: 'skyline_poster', emissive: [1.7, 1.55, 1.6] },
  screen_blue: { set: null, emissive: [0.5, 1.6, 2.8] }, vending: { set: null, tint: [0.05, 0.06, 0.08], emissive: [0.18, 0.26, 0.42] },
  glass_dark: { set: null, tint: [0.02, 0.025, 0.03], rough: 0.08, metal: 0 },
};
class Mats {
  constructor(glb) { this.glb = glb; this.idx = {}; }
  get(name) {
    if (this.idx[name] !== undefined) return this.idx[name];
    const d = DEFS[name];
    if (!d) throw new Error('no material ' + name);
    return (this.idx[name] = this.glb.pbr(name, TEX, d.set, d));
  }
}

/** a stage file: the static scenery in one node, animated pieces in their own named nodes */
class Stage {
  constructor() { this.m = new Mesher(); this.parts = []; }
  part(name, pos, fn) { const m = new Mesher(); fn(m); this.parts.push({ name, pos, m }); }
  write(file) {
    const glb = new Glb(), M = new Mats(glb);
    const mesh = (m, nm) => { const mi = {}; for (const k of m.groups.keys()) mi[k] = M.get(k); return glb.mesh(nm, m.prims(mi)); };
    glb.sceneNodes.push(glb.node({ name: 'Scenery', mesh: mesh(this.m, 'scenery') }));
    for (const p of this.parts) glb.sceneNodes.push(glb.node({ name: p.name, translation: p.pos, mesh: mesh(p.m, p.name) }));
    glb.write(join(OUT, file));
    let tris = 0; for (const m of [this.m, ...this.parts.map((p) => p.m)]) for (const g of m.groups.values()) tris += g.idx.length / 3;
    console.log(file, tris, 'tris', this.parts.length, 'animated parts');
  }
}

// ── shared pieces ──
/** a city block: a building with a facade, a cornice, a roof slab and a few roof props; bottom at y0 */
function building(m, x, z, w, d, y0, h, facade, side, trim, seed, o = {}) {
  const tile = o.tile ?? 7.2;
  m.box({ front: facade, left: o.sideFacade ? facade : side, right: o.sideFacade ? facade : side, back: side, top: 'roof_tar', bottom: side }, [x, y0 + h / 2, z - d / 2], [w, h, d],
    { uv: 2.4, facade: { tile, ox: Math.floor(hf(seed, 5) * 4) / 4, oy: Math.floor(hf(seed, 6) * 4) / 4 } });
  m.box(trim, [x, y0 + h + 0.25, z - d / 2], [w + 0.4, 0.5, d + 0.4], { uv: 1.5 });
  if (o.props !== false && h > 6) {
    if (hf(seed, 11) > 0.45) { // a water tank on legs
      const tx = x + (hf(seed, 12) - 0.5) * (w - 4), tz = z - d * (0.3 + 0.4 * hf(seed, 13)), ty = y0 + h + 0.5;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box('steel_dark', [tx + a * 1.0, ty + 1.2, tz + b * 1.0], [0.16, 2.4, 0.16], { uv: 1 });
      m.cyl('wood_dark', [tx, ty + 3.6, tz], 1.5, 2.6, { n: 18, uv: 2 });
      m.cyl('steel_dark', [tx, ty + 5.3, tz], 1.55, 0.8, { n: 18, uv: 2, r1: 0.1 });
    }
    if (hf(seed, 14) > 0.4) m.box('steel', [x + (hf(seed, 15) - 0.5) * (w - 3), y0 + h + 1.0, z - d * 0.5], [2.2, 1.5, 1.8], { uv: 1.2 });
  }
}
/** a row of party bulbs hung between two points with a sag */
function bulbString(m, a, b, sag, n, mat) {
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    if (prev) {
      const down = ([x, y, z]) => [x, y - 0.015, z];
      const n = [prev[2] - p[2], 0, p[0] - prev[0]], l = Math.hypot(...n);
      if (n[2] < 0) n[0] *= -1, n[2] *= -1;
      m.quad('steel_dark', down(prev), down(p), p, prev, n.map(v => v / l), [0, 0], [1, 0], [1, 0.015], [0, 0.015]);
    }
    if (i > 0 && i < n) m.sphere(mat, [p[0], p[1] - 0.08, p[2]], 0.05, 0.065, 0.05, { n: 8, rings: 6 });
    prev = p;
  }
}
/** an air conditioner box with a fan grille; the fan blades are a separate part (Fan*) */
function acUnit(st, m, x, y, z, i) {
  m.box('steel', [x, y + 0.55, z], [1.3, 1.1, 1.1], { uv: 1.1 });
  m.box('steel_dark', [x, y + 1.12, z], [1.35, 0.06, 1.15], { uv: 1 });
  m.cyl('steel_dark', [x, y + 1.16, z], 0.45, 0.04, { n: 20, uv: 1 });
  st.part('Fan' + i, [x, y + 1.2, z], (f) => { for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2; f.box('steel', [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [0.34, 0.015, 0.09], { uv: 1 }); } f.cyl('steel_dark', [0, 0, 0], 0.07, 0.04, { n: 10, uv: 1 }); });
}

// Seen across the harbour from a narrow range of angles. Give the cars
// depth with a roof and underframe, then batch the near-side details.
function harbourLine(st, deck, z) {
  st.part('HarbourLine', [-48,deck,z], b => {
    const panel = (mat,x,y,w,h,d) => b.quad(mat,
      [x-w/2,y-h/2,d],[x+w/2,y-h/2,d],[x+w/2,y+h/2,d],[x-w/2,y+h/2,d],
      [0,0,1],[0,0],[1,0],[1,1],[0,1]);
    b.box('steel_dark',[0,.54,0],[41.3,.52,2.2],{uv:2});
    for (let car=0; car<3; car++) {
      const x = (car-1)*14;
      b.box('steel',[x,1.86,0],[13.6,2.38,2.6],{uv:2});
      b.box('steel_dark',[x,3.14,0],[9.4,.23,2.05],{uv:2});
      panel('steel_red',x,1.09,13.52,.46,1.32);
      panel('steel_dark',x,2.18,13.52,1.22,1.32);
      for (let i=0; i<10; i++) {
        const u = x+(i-4.5)*1.32, door = i===1 || i===8;
        const blind = door ? 0 : .28*hf(i+car*10,32);
        panel('carriage',u,2.16-blind/2,door ? .96 : 1.11,door ? .98 : .84-blind,1.35);
        if (door) panel('steel_dark',u,1.76,.12,2.05,1.39);
        else if (hf(car,i)>.42) {
          const seat = u+.53*hf(i,car)-.26, y = 1.89+.2*hf(i,car+18);
          b.quad('steel_dark',[seat-.25,1.7,1.38],[seat+.25,1.7,1.38],
            [seat+.13,y-.07,1.38],[seat-.13,y-.07,1.38],
            [0,0,1],[0,0],[1,0],[1,1],[0,1]);
          b.cyl('steel_dark',[seat+.023,y,1.4],.126,.05,{axis:'z',n:8});
        }
      }
      for (const side of [-1,1]) panel('steel_dark',x+side*4.7,.26,2.1,.5,1.15);
    }
    panel('bulb_warm',20.52,1.23,.44,.28,1.4);
    panel('red_light',-20.52,1.23,.44,.28,1.4);
  });
}

// ── stage 1: a rooftop at dusk over the city ─────────────────────────────
function stage1() {
  const st = new Stage(), m = st.m;
  // the roof: pavers where we fight, tar beyond, a parapet with a rail at the far edge and at the sides
  m.box('roof_deck', [0, -0.15, 0.5], [32, 0.3, 11], { uv: 10.8, ox: 0.5, oy: 0.5 });
  m.box('roof_tar', [0, -0.16, -7.5], [32, 0.3, 5], { uv: 2 });
  m.box({ all: 'concrete', top: 'concrete_dark' }, [0, 0.5, -10.2], [32, 1.0, 0.4], { uv: 2 });
  for (const sx of [-1, 1]) m.box({ all: 'concrete', top: 'concrete_dark' }, [sx * 15.8, 0.5, -2.5], [0.4, 1.0, 15.8], { uv: 2 });
  for (let x = -15; x <= 15; x += 2.5) m.box('steel_dark', [x, 1.5, -10.2], [0.07, 1.0, 0.07], { uv: 1 });
  m.box('steel_dark', [0, 2.0, -10.2], [32, 0.06, 0.06], { uv: 1 });
  m.box('steel_dark', [0, 1.5, -10.2], [32, 0.04, 0.04], { uv: 1 });
  // a skylight frame and roof drains on the deck in front (it reads as a roof, not a stage)
  m.box('steel_dark', [-9.5, 0.12, 3.2], [2.4, 0.24, 1.6], { uv: 1 }); m.box('glass_dark', [-9.5, 0.25, 3.2], [2.2, 0.03, 1.4], { uv: 1 });
  for (const x of [-6, 6]) m.cyl('steel_dark', [x, 0.005, 2.2], 0.18, 0.01, { n: 14, uv: 1 });
  // the stair hut on the right with a door, a lamp and an antenna; a water tower on the left; air conditioners
  m.box({ all: 'concrete', top: 'roof_tar' }, [10.5, 1.6, -7.5], [3.6, 3.2, 3.4], { uv: 2.2 });
  m.box('concrete_dark', [10.5, 3.3, -7.5], [3.9, 0.25, 3.7], { uv: 1.5 });
  m.box('steel_red', [9.6, 1.1, -5.78], [1.0, 2.2, 0.08], { uv: 1 });
  m.box('steel_dark', [9.6, 2.35, -5.7], [0.5, 0.06, 0.2], { uv: 1 }); m.box('bulb', [9.6, 2.3, -5.62], [0.22, 0.05, 0.12], { uv: 1 });
  m.cyl('steel_dark', [11.4, 6.0, -8.2], 0.06, 5.2, { n: 8, uv: 1 }); m.box('steel_dark', [11.4, 7.6, -8.2], [1.4, 0.05, 0.05], { uv: 1 });
  st.part('Blink0', [11.4, 8.65, -8.2], (b) => b.sphere('red_light', [0, 0, 0], 0.09, 0.09, 0.09, { n: 8, rings: 6 }));
  const tx = -10, tz = -7.6;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box('steel_dark', [tx + a * 1.1, 1.6, tz + b * 1.1], [0.16, 3.2, 0.16], { uv: 1 });
  m.box('steel_dark', [tx, 3.25, tz], [2.8, 0.15, 2.8], { uv: 1 });
  m.cyl('wood_dark', [tx, 5.0, tz], 1.6, 3.4, { n: 24, uv: 2 });
  for (const y of [3.7, 5.0, 6.3]) m.cyl('steel_dark', [tx, y, tz], 1.63, 0.07, { n: 24, uv: 1, caps: false });
  m.cyl('steel_dark', [tx, 7.1, tz], 1.68, 0.9, { n: 24, uv: 2, r1: 0.12 });
  for (let k = 0; k < 8; k++) m.box('steel_dark', [tx + 1.3, 1.0 + k * 0.42, tz + 1.62], [0.4, 0.04, 0.04], { uv: 1 }); // a ladder
  acUnit(st, m, -4.5, 0, -8.6, 0); acUnit(st, m, -2.9, 0, -8.6, 1); acUnit(st, m, 5.5, 0, -8.8, 2);
  m.cyl('steel', [1.5, 0.35, -9.4], 0.18, 9, { axis: 'x', n: 12, uv: 1 }); m.cyl('steel', [1.5, 0.75, -9.5], 0.12, 9, { axis: 'x', n: 10, uv: 1 });
  // string lights from the hut to the water tower over the back of the roof
  bulbString(m, [-8.6, 4.2, -6.4], [8.7, 3.2, -5.8], 0.9, 26, 'bulb_warm');
  bulbString(m, [-8.6, 4.2, -6.4], [-15.8, 2.4, 1.0], 0.6, 14, 'bulb_warm');
  // The camera looks almost level across the ring. Keep a low band of
  // buildings below the parapet so the harbour opens up behind the fighters.
  const Y0 = -34;
  for (let i = 0, x = -60; x < 60; i++) {
    const w = 10 + hf(i, 1)*10, mid = x+w/2;
    const roof = Math.abs(mid) < 26 ? -8+hf(i, 2)*4 : 2+hf(i, 2)*9;
    building(m, mid, -22-hf(i, 3)*6, w, 14, Y0, roof-Y0,
      ['facade_dusk', 'facade_office', 'facade_tower'][i%3], 'concrete_dark', 'concrete_dark', i);
    x += w+3+hf(i, 4)*5;
  }
  // The far bank. Use narrower, stepped crowns on the skyline, leaving
  // space between districts for the sunset to come through.
  for (let row = 0; row < 2; row++) {
    const span = row ? 176 : 90;
    for (let i = 0, x = -span; x < span; i++) {
      const seed = 50+row*100+i, w = 5+hf(seed, 11)*(row ? 12 : 6);
      const mid = x+w/2, z = row ? -162-hf(i, 23)*36 : -87-hf(i, 13)*24;
      const edge = Math.min(1, Math.abs(mid/z)*2.6);
      const roof = (row ? 1 : -3)+(row ? 24 : 14)*edge*hf(seed, 12)+hf(seed, 9)*4;
      const facade = row ? (i%2 ? 'facade_far' : 'facade_far2') : (i%2 ? 'facade_office' : 'facade_tower');
      building(m, mid, z, w, 11, Y0, roof-Y0, facade, 'concrete_dark', 'concrete_dark', seed, {tile: 8, props:false});
      if (i%3 !== 0) {
        m.box(facade, [mid, roof+1.25, z-5], [w*.68, 1.8, 8], {uv:8});
        if (i%4 === 1) {
          m.box('steel_dark', [mid, roof+4, z-5], [.22,4,.22], {uv:1});
          m.box('red_light', [mid, roof+6, z-5], [.32,.32,.32]);
        }
      }
      x += w+1+hf(seed, 14)*4;
    }
  }
  // Suspension bridge. Flat ribbons for the distant cables and hangers
  // share the rail material. The lamps follow the sag of the main cable.
  const deck = -1.6, z = -57, crown = 8.45;
  m.box('steel_dark', [0, deck-.36, z], [104,.72,4], {uv:3});
  harbourLine(st,deck,z);
  for (const x of [-13, 27]) {
    for (const side of [-1,1]) {
      const px = x+side*.92;
      // Leave a clear opening for the train between the tower legs.
      for (const dz of [-2,2])
        m.box('concrete_dark', [px, (crown+Y0)/2, z+dz], [.78,crown-Y0,.8], {uv:2});
      m.box('steel', [px,crown,z], [.98,.55,5], {uv:1});
      m.box('red_light', [px,crown+.44,z], [.22,.36,.22]);
    }
    for (const y of [deck-1,2.8,crown-1.4]) m.box('steel', [x,y,z], [1.5,.65,4], {uv:1});
  }
  const ribbon = (x,y,u,v,width,mat,depth = z+2.1) => {
    const d = Math.hypot(v-y,u-x), dx = (v-y)*width/d, dy = (x-u)*width/d;
    m.quad(mat,[x+dx,y+dy,depth],[u+dx,v+dy,depth],[u-dx,v-dy,depth],[x-dx,y-dy,depth],
      [0,0,1],[0,0],[1,0],[1,1],[0,1]);
  };
  const height = t => .42+(crown-.65)*(1-Math.abs(t%20)/10)**2;
  for (let i = -19; i < 32; i++) {
    const x = -13+i*2;
    const y = height(i);
    ribbon(x,y,x+2,height(i+1),.095,'steel_dark');
    if (i%20) ribbon(x,deck,x,y,.044,'steel_dark');
    ribbon(x-.106,y,x+.106,y,.106,'bulb_warm',z+2.23);
  }
  // Same material as the print. Leave several texels on both sides
  // of the atlas seam for bilinear filtering and lower mip levels.
  m.quad('skyline_poster', [-210,-25,-235], [210,-25,-235],
    [210,95,-235], [-210,95,-235], [0,0,1],
    [.01,.985], [.99,.985], [.99,.515], [.01,.515]);
  // A single backlit print on a steel frame. The sun sits at the end
  // nearest the ring, visible even as the camera tightens on a throw.
  m.box('steel_dark', [12.8, 5.35, -24], [11.8, 6.2, 0.4], { uv: 1 });
  m.quad('skyline_poster', [7.2, 2.55, -23.79], [18.4, 2.55, -23.79],
    [18.4, 8.15, -23.79], [7.2, 8.15, -23.79], [0, 0, 1],
    [0.01, 0.4925], [0.99, 0.4925], [0.99, 0.0075], [0.01, 0.0075]);
  for (const x of [8, 12.8, 17.6]) {
    m.box('steel_dark', [x, 0.5, -24.3], [0.29, 6.5, 0.35], { uv: 1 });
    m.box('steel', [x, 2.26, -23.62], [0.25, 0.18, 1.2], { uv: 1 });
    m.box('steel_dark', [x, 2.4, -23.09], [0.86, 0.32, 0.32], { uv: 1 });
  }
  m.box('steel', [12.8, 2.18, -23.7], [11.9, 0.13, 1.02], { uv: 1 });
  // Insulated pipe runs, split collars and brackets behind the ring.
  for (const x of [-2.2,-.42,1.5,3.42,5.2]) {
    m.box('steel_dark',[x,.48,-9.7],[.13,.97,.18],{uv:1});
    for (const [y,z,r] of [[.35,-9.4,.2],[.75,-9.5,.14]]) {
      m.cyl('steel_dark',[x,y,z],r,.11,{axis:'x',n:12});
      m.box('steel',[x,y-r-.024,z],[.22,.05,.48],{uv:1});
    }
  }
  for (const x of [-1.62,3.92]) {
    for (const dx of [-.07,.07])
      m.cyl('steel_red',[x+dx,.35,-9.4],.237,.085,{axis:'x',n:14});
  }
  // Edge detail on the parapet and louvres on the ducts behind the spectators.
  m.box('steel', [0, 1, -10.2], [32, 0.065, 0.52], { uv: 1 });
  for (const [x, z] of [[-4.5, -8.6], [-2.9, -8.6], [5.5, -8.8]]) {
    for (const side of [-1,1])
      m.box('steel',[x+side*.565,.55,z+.585],[.052,.97,.084],{uv:1});
    m.box('steel_red',[x+.37,1.022,z+.56],[.25,.069,.026],{uv:1});
    m.box('steel_dark', [x, 0.55, z + 0.559], [1.08, 0.78, 0.02], { uv: 1 });
    for (let i = 0; i < 7; i++)
      m.box('steel', [x, 0.245 + i * 0.102, z + 0.593], [1, 0.041, 0.06], { uv: 1 });
  }
  st.write('stage1.glb');
}

// ── stage 2: a neon alley at night ───────────────────────────────────────
function fireEscape(m, x, zf, floors) {
  for (let k = 0; k < floors; k++) {
    const y = 3.4 + k * 3.2;
    m.box('plate', [x, y, zf + 0.7], [2.6, 0.08, 1.3], { uv: 1.2 });
    m.box('steel_dark', [x, y + 0.9, zf + 1.35], [2.6, 0.05, 0.05], { uv: 1 });
    for (const s of [-1, 0, 1]) m.box('steel_dark', [x + s * 1.28, y + 0.45, zf + 1.35], [0.05, 0.9, 0.05], { uv: 1 });
    for (let s = 0; s < 9; s++) m.box('plate', [x + 0.7, y - 0.25 - s * 0.33, zf + 0.6 - s * 0.0], [0.9, 0.05, 0.26], { uv: 1 });
  }
}
function sign(st, name, x, y, z, w, h, mat) {
  st.m.box('steel_dark', [x, y, z - 0.08], [w + 0.2, h + 0.2, 0.14], { uv: 1 });
  st.part(name, [x, y, z], (p) => { p.box(mat, [0, 0, 0], [w, h * 0.16, 0.04], { uv: 1 }); p.box(mat, [0, h * 0.34, 0], [w * 0.8, h * 0.12, 0.04], { uv: 1 }); p.box(mat, [0, -h * 0.34, 0], [w * 0.6, h * 0.12, 0.04], { uv: 1 }); for (const s of [-1, 1]) p.box(mat, [s * w * 0.5, 0, 0], [0.05, h, 0.04], { uv: 1 }); });
}
// Flat neon tubing sits on the front of each metal cabinet. Join the
// strokes with a half-width overlap and batch them with the alley lights.
function tubing(m,x,y,z,scale) {
  return (mat,width,...path) => {
    for(let i=1;i<path.length;i++) {
      const [a,b]=path[i-1], [c,d]=path[i];
      const r=width*.5/Math.hypot(c-a,d-b), u=(c-a)*r, v=(d-b)*r;
      const p=(h,k)=>[x+h*scale,y+k*scale,z];
      m.quad(mat,p(a-u+v,b-v-u),p(c+u+v,d+v-u),p(c+u-v,d+v+u),p(a-u-v,b-v+u),
        [0,0,1],[0,0],[1,0],[1,1],[0,1]);
    }
  };
}

function shopBadge(m,x,food) {
  const accent=food?'neon_pink':'neon_cyan';
  m.cyl('steel_dark',[x,1.87,-5.65],.639,.125,{axis:'z',n:36});
  const tube=tubing(m,x,1.87,-5.57,.54);
  const arc=(x,y,r,a,b,n)=>Array.from({length:n+1},(_,i)=>{
    const t=(a+(b-a)*i/n)*PI;
    return [x+r*Math.cos(t),y+r*Math.sin(t)];
  });
  tube(accent,.039,...arc(0,0,1,.08,1.92,36));
  if(food) {
    tube('neon_amber',.057,[-.68,.04],[.68,.04],...arc(0,.12,.67,-.08,-.92,14),[-.68,.04]);
    tube('neon_amber',.057,[-.26,-.63],[.26,-.63]);
    for(const a of [-.28,0,.28])
      tube(accent,.049,[a,.23],[a+.04,.34],[a-.04,.49],[a,.62]);
  } else {
    tube(accent,.053,[-.61,-.48],[.61,-.48],[.47,-.14],[-.47,-.14],[-.61,-.48]);
    tube(accent,.067,[-.12,-.15],[-.25,.23]);
    tube('neon_pink',.068,...arc(-.3,.42,.194,0,2,16));
    for(const a of [.15,.39]) tube('neon_pink',.075,[a-.047,-.02],[a+.047,-.02]);
  }
}

// Vertical katakana. The long vowel mark runs down the sign.
function alleyLetters(m,x,y,z,food) {
  const mat=food?'neon_pink':'neon_cyan';
  const glyph=(h,...pts)=>tubing(m,x,y+h,z,.18)(mat,.185,...pts);
  if(food) { // ラーメン
    glyph(.69,[-.68,.88],[.7,.88]);
    glyph(.69,[-.92,.29],[.91,.29],[.64,-.4],[.22,-.8],[-.31,-1]);
    glyph(.23,[0,.84],[0,-.84]);
    glyph(-.23,[.65,.94],[.32,.14],[-.24,-.54],[-.92,-.97]);
    glyph(-.23,[-.61,.46],[.8,-.58]);
    glyph(-.69,[-.89,.78],[-.29,.43]);
    glyph(-.69,[-.81,-.83],[-.06,-.62],[.56,-.07],[.88,.54]);
  } else { // ゲーム
    glyph(.6,[-.5,.76],[-.71,.12],[-1,-.19]);
    glyph(.6,[-.65,.29],[.81,.29]);
    glyph(.6,[.29,.27],[.16,-.44],[-.25,-.96]);
    for(const dx of [.34,.8]) glyph(.6,[dx,1.07],[dx+.13,.76]);
    glyph(0,[0,.9],[0,-.9]);
    glyph(-.61,[-.1,.92],[-.87,-.68],[.74,-.49]);
    glyph(-.61,[.38,.14],[.96,-.83]);
  }
}

// An illuminated drinks kiosk and a shuttered late-night arcade. Keep the
// hot signs outside the centre of the action when both fighters close in.
function nightMarket(m) {
  const light = (mat,x,y,z,w,h) => m.box(mat,[x,y,z],[w,h,.028]);
  m.box('steel_red',[2,1,-5.95],[1.1,2,.7]);
  light('glass_dark',2,1.23,-5.58,.96,1.26);
  for (let j=0;j<3;j++) {
    const y=.85+j*.32;
    for (let i=0;i<7;i++) {
      const x=1.625+.125*i;
      const mat=['steel_red','steel_blue','steel_green','plate'][(i*7+j*3)%4];
      m.cyl(mat,[x,y,-5.52],.052,.18,{n:8});
      m.cyl(i%3?'steel':'brass',[x,y+.074,-5.52],.053,.019,{n:8});
      light('paper_lamp',x,y-.12,-5.46,.046,.018);
    }
    light('steel_dark',2,y-.129,-5.49,.96,.07);
  }
  light('neon_cyan',2,1.775,-5.55,.94,.046);
  light('steel_dark',2,.33,-5.58,.72,.21);
  light('neon_amber',2,.41,-5.55,.58,.016);
  for (const s of [-1,1]) {
    const x=4.63*s;
    m.box('steel_dark',[x,1.34,-5.89],[3.12,2.68,.2]);
    shopBadge(m,x-s*.56,s<0);
    for(let i=0;i<21;i++) light('steel',x,.13*i+.05,-5.77,3.12,.016);
    m.box('steel_dark',[x,2.89,-5.51],[3.54,.38,1.06]);
    light(s<0?'neon_pink':'neon_cyan',x,2.735,-4.97,3.42,.034);
    for(const dx of [-1.5,1.5]) {
      m.box('plate',[x+dx,1.34,-5.68],[.18,2.68,.24]);
      m.cyl('steel_dark',[x+dx,.44,-5.21],.083,.88,{n:10});
      for (const h of [.55,.69]) m.cyl('brass',[x+dx,h,-5.21],.085,.072,{n:10});
    }
    // Gauntlet of vertical light boxes receding into the cross street.
    for(let i=0;i<5;i++) {
      const y=2.7+.5*hf(i,s+23), z=-6.5-i*1.64, u=s*(2.41+.21*hf(i,103));
      const glow=['neon_pink','neon_cyan','neon_amber','neon_violet'][(i+(s>0?1:0))%4];
      m.box('steel_dark',[u,y,z],[.68,2,.24]);
      for(const dy of [-.73,.73]) m.box('steel',[s*2.83,y+dy,z],[.48,.068,.07]);
      light(glow,u+.29*s,y,z+.13,.018,1.95);
      if(!i) alleyLetters(m,u,y,z+.142,s<0);
      else {
        const tube=tubing(m,u,y,z+.142,1);
        for(let j=0;j<3;j++) {
          const h=.52-j*.46;
          if(i%2) tube(glow,.033,[-.18,h+.12],[0,h-.07],[.18,h+.12]);
          else tube(glow,.038,[-.16,h],[0,h+.18],[.16,h],[0,h-.18],[-.16,h]);
        }
      }
    }
  }
  bulbString(m,[-3,4,-9],[3,4.55,-9],.72,13,'bulb_warm');
  bulbString(m,[-3,4.6,-11],[3,3.6,-11],.55,10,'lantern_red');
}
function stage2() {
  const st = new Stage(), m = st.m;
  m.box('ground_wet', [0, -0.15, -4], [36, 0.3, 30], { uv: 4.8 });
  // the back: two buildings with a passage between them that opens onto a lit street
  building(m, -9.5, -6, 13, 8, 0, 15, 'facade_alley', 'brick_dark', 'concrete_dark', 1, { props: false });
  building(m, 9.5, -6, 13, 8, 0, 13, 'facade_alley', 'brick_dark', 'concrete_dark', 2, { props: false });
  for (const sx of [-1, 1]) m.box('brick_dark', [sx * 3.05, 7, -10], [0.1, 14, 8], { uv: 2.6 }); // passage walls
  for (const sx of [-1, 1]) m.box('brick', [sx * 16, 7, 0], [1, 14, 12], { uv: 2.6 }); // the side walls
  for (let i = 0; i < 5; i++) building(m, -16 + i * 8, -22, 7.6, 6, 0, 10 + hf(i, 31) * 8, 'facade_neon', 'brick_dark', 'steel_dark', 10 + i, { props: false, tile: 6 });
  m.box('brick_dark', [0, 15, -30], [60, 30, 1], { uv: 2.6 });
  // dressing along the back wall
  fireEscape(m, -11, -6, 3); fireEscape(m, 8.5, -6, 3);
  for (const x of [13]) m.cyl('steel', [x, 7, -5.85], 0.09, 14, { n: 10, uv: 1 });
  m.box('steel_green', [-7, 0.7, -5.2], [2.4, 1.3, 1.2], { uv: 1.2 }); m.box('steel_dark', [-7, 1.42, -5.25], [2.5, 0.12, 1.3], { uv: 1 }); // dumpsters
  m.box('steel_blue', [6.8, 0.7, -5.2], [2.2, 1.3, 1.2], { uv: 1.2 }); m.box('steel_dark', [6.8, 1.42, -5.25], [2.3, 0.12, 1.3], { uv: 1 });
  for (const [x, z, s] of [[-9.6, -4.9, 0.9], [-9.4, -4.9, 0.8], [10.3, -5.2, 0.85]]) m.box('wood', [x, s / 2 + (x === -9.4 ? 0.9 : 0), z], [s, s, s], { uv: 0.9 });
  for (let i = 0; i < 6; i++) m.sphere('bag', [-5 + (i % 3) * 0.55 + (i > 2 ? 11.2 : 0), 0.3, -5.3 + (i % 2) * 0.3], 0.38, 0.32, 0.34, { n: 12, rings: 8, bump: (x, y, z) => 1 + 0.08 * Math.sin(x * 9 + z * 7) + (y < -0.5 ? -0.25 : 0) });
  nightMarket(m);
  acUnit(st, m, -13, 5.2, -5.3, 0);
  // neon signs on the walls (they flicker: separate parts), and a sign arch over the passage
  sign(st, 'Sign0', -6.5, 5.2, -5.9, 3.2, 1.0, 'neon_pink');
  sign(st, 'Sign1', 6.0, 6.2, -5.9, 2.6, 0.9, 'neon_cyan');
  sign(st, 'Sign2', 12.6, 4.4, -5.9, 2.0, 1.2, 'neon_amber');
  sign(st, 'Sign3', 0, 9.0, -5.7, 4.6, 1.0, 'neon_violet');
  m.box('screen_blue', [-13.2, 2.6, -5.94], [2.2, 1.2, 0.05], { uv: 1 });
  // cables across the alley with red lanterns hanging (they sway: Lamp parts, pivot at the top)
  for (const [z, y] of [[-5.0, 4.81], [-12.0, 5.2]]) {
    m.box('steel_dark', [0, y, z], [32, 0.03, 0.03], { uv: 1 });
    for (let i = 0; i < 7; i++) { const x = -9 + i * 3 + (z > -2 ? 1.5 : 0); st.part('Lamp' + st.parts.length, [x, y, z], (p) => { p.box('steel_dark', [0, -0.25, 0], [0.015, 0.5, 0.015], { uv: 1 }); p.sphere('lantern_red', [0, -0.75, 0], 0.22, 0.3, 0.22, { n: 12, rings: 8, bump: (a, b, c) => 1 + 0.04 * Math.cos(Math.atan2(c, a) * 10) }); p.cyl('steel_dark', [0, -0.45, 0], 0.12, 0.05, { n: 10, uv: 1 }); p.cyl('steel_dark', [0, -1.05, 0], 0.1, 0.05, { n: 10, uv: 1 }); }); }
  }
  st.write('stage2.glb');
}

// ── stage 3: a dojo courtyard on a mountain in the afternoon ─────────────
function tree(m, x, z, h, crown, mat, seed, pine = false) {
  m.cyl('bark', [x, h / 2, z], 0.3, h, { n: 14, uv: 2, r1: 0.2 });
  const branches = pine ? 6 : 5;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * PI * 2 + hf(seed, i) * 0.8, y = h * (0.55 + 0.4 * (i / branches)), L = (pine ? 2.6 : 2.2) * (1 - 0.4 * (i / branches));
    const ex = x + Math.cos(a) * L, ez = z + Math.sin(a) * L * 0.6, ey = y + (pine ? 0.2 : 0.9);
    const n = 6;
    for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n; const p0 = [x + (ex - x) * t0, y + (ey - y) * t0, z + (ez - z) * t0], p1 = [x + (ex - x) * t1, y + (ey - y) * t1, z + (ez - z) * t1]; m.box('bark', [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2], [Math.abs(p1[0] - p0[0]) + 0.14 * (1 - t0), Math.abs(p1[1] - p0[1]) + 0.14 * (1 - t0), Math.abs(p1[2] - p0[2]) + 0.14 * (1 - t0)], { uv: 1 }); }
    const cr = crown * (0.75 + 0.5 * hf(seed, i + 10));
    m.sphere(mat, [ex, ey + 0.2, ez], cr * (pine ? 1.3 : 1), cr * (pine ? 0.45 : 0.7), cr * (pine ? 1.0 : 0.9), { n: 14, rings: 9, uv: 1.4, bump: (a, b, c) => 1 + 0.16 * Math.sin(a * 7 + seed) * Math.cos(c * 6 + i) + 0.1 * Math.sin(b * 9) });
  }
  m.sphere(mat, [x, h + crown * 0.4, z], crown * 1.2, crown * (pine ? 0.5 : 0.8), crown, { n: 16, rings: 10, uv: 1.4, bump: (a, b, c) => 1 + 0.14 * Math.sin(a * 6 + seed) * Math.cos(c * 5) + 0.08 * Math.sin(b * 11) });
}
function stoneLantern(st, m, x, z, i) {
  m.box('rock', [x, 0.15, z], [0.9, 0.3, 0.9], { uv: 1 });
  m.cyl('rock', [x, 0.75, z], 0.16, 0.9, { n: 10, uv: 1 });
  m.box('rock', [x, 1.25, z], [0.7, 0.14, 0.7], { uv: 1 });
  m.box('paper_lamp', [x, 1.55, z], [0.42, 0.42, 0.42], { uv: 1 });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box('rock', [x + a * 0.24, 1.55, z + b * 0.24], [0.1, 0.46, 0.1], { uv: 1 });
  m.cyl('rock', [x, 1.95, z], 0.62, 0.35, { n: 6, uv: 1, r1: 0.1 });
  void st; void i;
}
// The four centre screens slide away. A distant bell tower and layers of
// blossom remain visible between the fighters when the camera is tight.
function garden(m) {
  const beam = (mat, a, b, r, tip = r) => {
    const t = Math.atan2(b[1]-a[1], b[0]-a[0]);
    m.sheet(mat, [a,b].map(([x,y,z], k) => Array.from({length:9}, (_,i) => {
      const u = PI*i/4, s = k ? tip : r, q = s*Math.cos(u);
      return [x-q*Math.sin(t), y+q*Math.cos(t), z+s*Math.sin(u)];
    })), {uv:1, twoSided:true});
  };
  for (let i = -4; i <= 4; i++) {
    if (!i) continue;
    const x = i * 2.75;
    m.cyl('lacquer_red',[x,3,-5.6],.2,5.5,{n:20,uv:1});
    for (const y of [.61, 4.66, 5.14]) {
      m.cyl('lacquer_black',[x,y,-5.6],.233,.22,{n:20,uv:1});
      for (const dy of [-.085,.085]) m.cyl('brass',[x,y+dy,-5.6],.24,.027,{n:20});
    }
    m.box('wood_dark',[x,4.96,-5.6],[.82,.21,.55]);
    m.box('lacquer_red',[x,5.19,-5.6],[1.22,.22,.67]);
  }
  for (const s of [-1,1]) {
    for (let i=0;i<2;i++) {
      const x = s*(6.875+i*2.75);
      m.box('shoji',[x,2.7,-7.7],[2.74,4.4,.08],{uv:2.5});
      for (let j=-2;j<=2;j++) m.box('wood_dark',[x+j*.65,2.7,-7.63],[.055,4.4,.08]);
      for (const y of [.86,1.13,4.31,4.6]) m.box('wood_dark',[x,y,-7.59],[2.74,.072,.1]);
    }
    // Low balustrade along the rear edge of the viewing gallery.
    for (let i=0;i<18;i++) m.box('lacquer_red',[s*(.15+.3*i),.85,-7.58],[.06,.7,.08]);
    for (let i=1;i<=3;i++) {
      const x = s*1.8*i;
      m.box('lacquer_black',[x,.96,-7.58],[.15,.92,.15]);
      m.sphere('brass',[x,1.44,-7.58],.095,.13,.095,{n:10,rings:6});
    }
  }
  for (const y of [.59,1.18]) m.box('lacquer_red',[0,y,-7.58],[11,.113,.15]);
  m.box('lacquer_black',[0,1.26,-7.58],[11,.052,.18]);
  m.box('wood_dark',[0,4.81,-5.6],[22,.16,.26]);
  // Curving copper-capped eaves over narrowing storeys.
  for (let j=0;j<4;j++) {
    const x=2.8, z=-46, y=j*2.15, w=5.7-.62*j;
    m.box('wood_dark',[x,y+1,z],[w,2.2,w]);
    for(let i=-3;i<=3;i++) {
      m.box('lacquer_red',[x+i*w/6,y+1,z+w*.5],[.15,2.1,.16]);
      if (i<3) m.box('paper_lamp',[x+(i+.5)*w/6,y+1.29,z+w*.5],[w/12,.76,.08]);
    }
    for (const h of [1.16,1.53])
      m.box('wood_dark',[x,y+h,z+w*.5+.061],[w,.055,.046]);
    const rows = [0,.1,.45,1].map(t => Array.from({length:25},(_,i)=>{
      const u=(i-12)/12;
      return [x+w*(1-.6*t)*u,y+1.84+.61*u**4*(1-t)+1.12*t*t,z+w*(1-.6*t)];
    }));
    m.sheet('roof_tiles',rows,{uv:1.8,twoSided:true});
    // The sun catches the outer corners, the railing sits in shade.
    for (const h of [.26,.57]) m.box('lacquer_red',[x,y+h,z+.68*w],[1.44*w,.08,.11]);
    m.box('wood_dark',[x,y+.15,z+.58*w],[1.49*w,.2,.27*w]);
    for (let i=-5;i<=5;i++) m.box('lacquer_black',[x+i*w*.14,y+.38,z+.68*w],[.063,.55,.09]);
    for (const side of [-1,1]) {
      const [ex,ey,ez]=rows[0][side<0?1:23];
      m.cyl('brass',[ex,ey-.24,ez],.033,.48,{n:5});
      m.sphere('lantern_red',[ex,ey-.6,ez],.13,.2,.13,{n:7,rings:4});
    }
    for(let i=0;i<24;i++) beam('lacquer_black',rows[0][i],rows[0][i+1],.095);
  }
  m.cyl('brass',[2.8,10,-46],.18,2.4,{r1:.025});
  // Sweeping boughs reach into the space above the ring. Tiny clusters
  // share three materials so individual petals don't cost extra draws.
  for (const side of [-1,1]) {
    const z=side<0?-9.6:-12.6;
    let start=[side*5.2,0,z];
    for(let b=0;b<6;b++) {
      const end=[side*(5.2-.62*b),2+1.18*Math.sqrt(b)+(side>0?.6:0),z+.3*Math.sin(b)];
      beam('bark',start,end,.26-.038*b,.22-.038*b);
      for(let k=0;k<6;k++) {
        const seed=(side+1)*60+b*6+k;
        const a=hf(seed,201)*PI*2;
        const tip=[end[0]+1.32*Math.cos(a),end[1]+hf(seed,202)*1.26-.35,end[2]+1.3*Math.sin(a)];
        beam('bark',end,tip,.058,.009);
        for(let j=0;j<104;j++) {
          const n=seed*100+j, u=hf(n,301)*PI*2, r=Math.sqrt(hf(n,302));
          const x=tip[0]+r*.89*Math.cos(u), y=tip[1]+.57*hf(n,303)-.3*r*r, z0=tip[2]+r*.74*Math.sin(u);
          const h=.023+.065*hf(n,304), p=hf(n,305);
          const mat=p<.23?'petal_light':p<.68?'petal':'petal_dark';
          const roll=hf(n,306)*PI, c=h*Math.cos(roll), s=h*Math.sin(roll);
          m.quad(mat,[x-c,y-s,z0],[x+s*.61,y-c*.61,z0+h*.44],
            [x+c,y+s,z0],[x-s*.61,y+c*.61,z0-h*.44],
            [0,.72,.69],[0,.5],[.5,1],[1,.5],[.5,0]);
        }
      }
      start=end;
    }
  }
}

// The camera travels horizontally. Give each saddle its own depth so the
// ridges separate as the fight moves, with the bell tower in the low pass.
function valley(m) {
  function ridge(depth,mat,seed,heights,trees) {
    const n=240;
    const crest=Array.from({length:n+1},(_,i)=>{
      const q=i/n*(heights.length-1), j=Math.min(heights.length-2,Math.floor(q));
      const rise=heights[j]+(heights[j+1]-heights[j])*(q-j);
      const crags=.006*Math.sin(i*.47+seed)+.003*Math.sin(i*1.17)+.006*(hf(i,seed)-.5);
      return [(i/n-.5)*1.36*depth,1.4+depth*(rise+crags),-depth*(1+.046*Math.cos(i*.14+seed))];
    });
    // Spurs fan out from the crest. Keep their rock folds broad at this scale.
    const rows=[1,.54,.22,0].map(t=>crest.map(([x,y,z],i)=>[
      x+depth*.025*t*Math.sin(i*.16),y-(y+depth*.09)*t,
      z+depth*t*(.18+.044*Math.sin(i*.27+seed)+.025*Math.cos(i*.53))
    ]));
    m.sheet(mat,rows,{up:[0,0,1],uv:.16*depth});
    if (!trees) return;
    // Staggered whorls of cedar foliage. Set each trunk into the slope
    // between two exact crest samples, including steep sections.
    for(let i=0;i<n;i++) {
      const a=crest[i], b=crest[i+1];
      for(let k=0;k<2;k++) {
        const id=2*i+k, f=(k+hf(id,seed+4))*.5;
        const [x,y,z]=a.map((v,j)=>v+(b[j]-v)*f);
        const h=(.009+.028*hf(id,seed+5))*(.78+.24*Math.cos(i*.19))*depth;
        const lean=h*(hf(id,seed+6)-.5)*.18;
        for(let l=0;l<3;l++) {
          const w=h*(.22-.041*l)*(.68+.67*hf(id,seed+10+l));
          const base=y+h*(.24*l-.16), cx=x+lean*l/3;
          m.tri(mat,[cx-w,base,z],[cx+w,base+(.24*hf(id,seed+14+l)-.12)*h,z],[cx+lean*.5,base+h*(.52+.15*hf(id,seed+19+l)),z],
            [0,.28,.96],[0,1],[1,1],[.5,0]);
        }
      }
    }
  }
  ridge(111,'mountain_far',31,[.18,.27,.14,.10,.16,.132,.075,.109,.062,.043,.092,.16,.128,.23,.15,.12,.18],false);
  ridge(62,'mountain',53,[.16,.12,.11,.18,.10,.075,.048,.042,.008,-.016,.027,.093,.12,.084,.16,.11,.14],true);
  ridge(29,'leaves_dark',67,[.09,.13,.06,.11,.052,.021,.004,-.019,-.025,-.022,-.002,.042,.058,.13,.08,.15,.12],true);
}

// A barrel drum cradled between two lacquered rails on the veranda.
function verandaDrum(m) {
  const x = 5, y = 1.24, z = -7;
  for (const side of [-1, 1]) {
    const foot = x + .338 * side;
    m.box('lacquer_black', [foot,.548,z], [.155,.096,.96]);
    m.box('wood_dark', [foot,.72,z], [.105,.27,.72]);
    m.box('lacquer_red', [foot,.834,z], [.124,.079,.87]);
    m.box('brass', [foot,.834,z+.437], [.12,.073,.012]);
  }
  m.box('wood_dark', [x,.666,z], [.64,.065,.12]);
  const shell = (mat, depth, r, h, r1 = r, caps = false) =>
    m.cyl(mat, [x,y,z+depth], r, h, {axis:'z', n:40, r1, caps, uv:1.8});
  const rings = [[-.42,.48],[-.32,.516],[-.17,.548],[0,.557],[.17,.548],[.32,.516],[.42,.48]];
  for (let i=1; i<rings.length; i++) {
    const [a,r] = rings[i-1], [b,s] = rings[i];
    shell('lacquer_red',(a+b)/2,r,b-a,s);
  }
  for (const side of [-1,1]) {
    shell('lacquer_black',side*.377,.51,.094,.51,true);
    shell('brass',side*.335,.514,.014);
    shell('brass',side*.425,.492,.009,.492,true);
    shell('drum_skin',side*.436,.48,.018,.48,true);
  }
  for (let i=0; i<40; i++) {
    const a = i*PI/20;
    m.cyl('lacquer_black',[x+.445*Math.cos(a),y+.445*Math.sin(a),z+.45],.014,.013,{axis:'z', n:6});
  }
  // A concentric ink border and three swept commas on the hide.
  const ink = (...points) => {
    const uv = points.map(([px,py]) => [px-x,py-y]);
    m[points.length === 3 ? 'tri' : 'quad']('lacquer_black',...points,[0,0,1],...uv);
  };
  const polar = (a,r) => [x+r*Math.cos(a), y+r*Math.sin(a), z+.446];
  for (let i=0; i<56; i++) {
    const a = i*PI/28, b = (i+1)*PI/28;
    ink(polar(a,.345),polar(a,.363),polar(b,.363),polar(b,.345));
  }
  for (let i=0; i<3; i++) {
    const a = i*2*PI/3;
    const stroke = t => {
      const mid = .16 + .136*t*t, width = .132*Math.sqrt(Math.max(0,1-(1-2*t)**2))*(1.35-t);
      return [polar(a+2*t,mid-width),polar(a+2*t,mid+width)];
    };
    for (let j=0; j<20; j++) {
      const [p,q] = stroke(j/20), [r,s] = stroke((j+1)/20);
      if (!j) ink(p,s,r);
      else if (j===19) ink(p,q,r);
      else ink(p,q,s,r);
    }
  }
}

function stage3() {
  const st = new Stage(), m = st.m;
  m.box('blossom_court', [0, -0.15, -1], [36, 0.3, 26], { uv: 11.2, ox:.5, oy:.5 });
  // the hall: a raised wooden veranda, red pillars, paper screens lit from inside, a deep curved tiled roof
  m.box('deck', [0, 0.25, -6.6], [24, 0.5, 2.4], { uv: 2 });
  m.box('stone_moss', [0, 0.1, -5.25], [24.4, 0.2, 0.5], { uv: 1.2 }); // the step
  garden(m);
  m.box('plaster_white', [0, 6.1, -7.7], [24, 1.6, 0.3], { uv: 2 });
  m.box('lacquer_black', [0, 5.6, -5.6], [24.4, 0.4, 0.4], { uv: 1 });
  for (const sx of [-1, 1]) m.box('plaster_white', [sx * 12.1, 3.2, -8.5], [0.4, 6.4, 6], { uv: 2 });
  // the roof: rows of curved tiles from the eaves (z -4, rising at the corners) up to the ridge
  const rows = [];
  for (let j = 0; j <= 10; j++) {
    const t = j / 10, row = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, x = -14 + 28 * u, edge = Math.pow(Math.abs(u - 0.5) * 2, 4);
      const z = -3.6 - 7.4 * t, y = 5.9 + 4.4 * Math.pow(t, 1.3) + 0.7 * edge * (1 - t) - 0.35 * Math.sin(t * PI) * 0;
      row.push([x, y + 0.4 * (1 - t) * (1 - t) * 0 , z]);
    }
    rows.push(row);
  }
  m.sheet('roof_tiles', rows, { uv: 2.2, twoSided: true });
  m.box('lacquer_black', [0, 10.4, -11.0], [28.6, 0.5, 0.6], { uv: 1 }); // the ridge
  for (const sx of [-1, 1]) m.box('lacquer_black', [sx * 14.1, 7.9, -7.3], [0.3, 0.35, 8], { uv: 1 });
  // courtyard walls with small roofs at the sides
  for (const sx of [-1, 1]) {
    m.box('plaster_white', [sx * 16.5, 1.4, 0], [0.5, 2.8, 14], { uv: 2 });
    m.box('roof_tiles', [sx * 16.5, 2.95, 0], [1.4, 0.25, 14.4], { uv: 2.2 });
  }
  // trees: a cherry in bloom on the left, pines on the right and far behind
  tree(m, -11.5, -3.2, 4.6, 1.8, 'leaves_pink', 1);
  tree(m, -14.5, -1.0, 3.8, 1.5, 'leaves_pink', 2);
  tree(m, 12, -3.8, 5.2, 1.6, 'leaves_green', 3, true);
  tree(m, 14.8, -1.2, 4.2, 1.3, 'leaves_dark', 4, true);
  // Leave the central pass clear of the low polygon garden canopies.
  for (let i = 0; i < 9; i++) if(i<3 || i>5) tree(m, -24 + i * 6 + hf(i, 41) * 3, -16 - hf(i, 42) * 6, 6 + hf(i, 43) * 4, 2.2, i % 2 ? 'leaves_dark' : 'leaves_green', 10 + i, true);
  stoneLantern(st, m, -7.6, -4.4, 0); stoneLantern(st, m, 7.6, -4.4, 1);
  // a weapon rack and a drum on the veranda
  m.box('wood_dark', [-4.2, 1.3, -7.2], [2.2, 0.08, 0.2], { uv: 1 }); m.box('wood_dark', [-4.2, 1.9, -7.2], [2.2, 0.08, 0.2], { uv: 1 });
  for (let i = 0; i < 6; i++) m.cyl('wood', [-5.1 + i * 0.36, 1.6, -7.15], 0.022, 2.0, { n: 6, uv: 1 });
  verandaDrum(m);
  // hanging paper lanterns under the eaves (they sway)
  for (let i = 0; i < 6; i++) { const x = (i < 3 ? -1 : 1) * [1.98, 3.47, 6.4][i%3]; st.part('Lamp' + i, [x, 4.8 - .23*(i%3), -5.3], (p) => { p.box('steel_dark', [0, .1, 0], [.02, 1.34, .02], { uv: 1 });
    for (const y of [-.43,-1.17]) p.cyl('lacquer_black',[0,y,0],.17,.07,{n:16});
    p.sphere(i%3 ? 'lantern_red':'paper_lamp', [0,-.8,0], .26,.43,.26, { n: 12, rings: 8, bump: (a, b, c) => 1 + 0.04 * Math.cos(Math.atan2(c, a) * 12) }); }); }
  valley(m);
  // the courtyard ends in a low wall with a gate looking out over the valley
  m.box('plaster_white', [0, 0.6, -14.5], [40, 1.2, 0.5], { uv: 2 }); m.box('roof_tiles', [0, 1.3, -14.5], [40.6, 0.2, 1.0], { uv: 2.2 });
  st.write('stage3.glb');
}

const want = process.argv.slice(2);
if (!want.length || want.includes('1')) stage1();
if (!want.length || want.includes('2')) stage2();
if (!want.length || want.includes('3')) stage3();
