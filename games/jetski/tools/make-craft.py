# The sit-down craft, assets/models/craft.glb, from its generated source art/craft-source.glb (TRELLIS.2 from a reference
# picture: CREDITS). Headless Blender, absolute paths (the flatpak's working directory is /app):
#   flatpak run --filesystem=home org.blender.Blender --background --factory-startup \
#     --python <abs>/games/jetski/tools/make-craft.py [-- --src <glb>] [--out <glb>] [--measure]
# The same source gives the same file, byte for byte. In the game's frame (forward +z, up +y, the waterline about y = 0):
#   1. level: the generator modelled the craft as its reference picture saw it, from above the bow, so its bottom comes
#      out bent like a banana, the stern up. Each slice along the hull is lowered so the bottom aft of its lowest point
#      runs level (a planing hull's flat run to the stern). PITCH can tilt it first; 0, as a nose-up tilt showed the bow's
#      blunt front and lost the hull's long, low line.
#   2. scale to 3.1 m long, centred across, the flat bottom at y = -0.2 (where the first hull's keel sat: sim.c SIT_LIFT
#      floats it). The rider node moves onto this hull's seat and bars (view.c SIT_RIDER_Y, SIT_RIDER_Z).
#   3. the bars (every face over the cowl's top) become their own node, Bars, which view.c turns with the steering; its
#      origin is on the column, and the grips 0.354 m either side of it (rider.c reaches for them there). Aft of the
#      bow the generated hull falls apart (its side opens into a slot under the rail, the rail peels off at the back, the
#      rear deck and transom are shards over a tangle of fittings), so from just behind the hood only the console and
#      the seat are kept and the rest is lofted: the last whole section carried aft, easing into a clean deck, to a flat
#      transom over a ride plate and the jet's nozzle (ZL, DECK below). Loose shards of the source are left out.
#   4. smoothed once and collapsed to TRIS triangles (hard edges over SMOOTH degrees kept), the source UVs kept. Each
#      face then takes a material by the texture under it: the light body "deck" (paint() gives it the racer's colour;
#      the texture multiplies it, so the moulded detail and the black rails stay), the dark seat, rails and trim "dark"
#      (only where nearly all the texture under the face is dark, so no unpainted light shard shows along a dark band).
#      The loft joins the hull with its own plain colours. One primitive per material.
#   5. the texture resampled to 1024 px and its light body lifted to white (so the racer's colour reads true), JPEG.
# --measure prints the levelled hull's heights slice by slice (to place the bars and the rider by) and stops.
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
SRC = opt('--src', os.path.join(GAME, 'art/craft-source.glb'))
OUT = opt('--out', os.path.join(GAME, 'assets/models/craft.glb'))

PITCH = float(os.environ.get('CRAFT_PITCH', '0'))  # degrees nose up
LENGTH = 3.1         # metres, stem to stern
KEEL = -0.2          # the flat bottom's height in the craft's frame
TRIS = 16000         # about twice the first hull's 7940: at 8000 the collapse folds the hood into shards
BARS_TRIS = 1100     # of those, the bars'
PRESMOOTH = int(os.environ.get('CRAFT_PRESMOOTH', '1'))       # smoothing passes before the collapse (the generated surface is a little lumpy)
SMOOTH = float(os.environ.get('CRAFT_SMOOTH', '60'))         # degrees: an edge sharper than this stays hard in the normals (the collapse leaves the generated surface's lumps as folds of 35 to 50 degrees, which shade smooth under this)
BAR_CUT, BAR_Z = 0.93, (-0.42, 0.34)   # the bars: over this height, between these z
TEX = 1024
LIGHT = 0.42         # texture luminance over this is the light body: "deck"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert len(meshes) == 1, 'one mesh in the source'
ob = meshes[0]
me = ob.data
src_img = None
for n in me.materials[0].node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image and src_img is None:
        for l in n.outputs['Color'].links:
            if l.to_socket.name == 'Base Color': src_img = n.image
assert src_img, 'the source has a base colour texture'

def game_xyz(co):  # Blender (x, y, z) -> the game's (the glTF importer turns glTF's y up into Blender's z up)
    return (co[0], co[2], -co[1])
def select_only(objs, active):
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = active
co = np.zeros(len(me.vertices) * 3, dtype=np.float64); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
co = co @ np.array(ob.matrix_world)[:3, :3].T + np.array(ob.matrix_world)[:3, 3]
p = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
ob.matrix_world = ob.matrix_world.Identity(4)

# ── 1. level: pitched nose up about x (a forward point rises), then the bottom aft of its lowest point brought level ──
a = math.radians(PITCH)
y, z = p[:, 1].copy(), p[:, 2].copy()
p[:, 1] = y * math.cos(a) + z * math.sin(a)
p[:, 2] = -y * math.sin(a) + z * math.cos(a)
# the bottom along the centre line, slice by slice (a low percentile, so fittings hanging under the stern do not count)
z0, z1 = p[:, 2].min(), p[:, 2].max()
NB = 48
edges = np.linspace(z0, z1, NB + 1); mids = (edges[:-1] + edges[1:]) / 2
half = np.abs(p[:, 0]).max()
keel = np.full(NB, np.nan)
for i in range(NB):
    s = p[(p[:, 2] >= edges[i]) & (p[:, 2] < edges[i + 1]) & (np.abs(p[:, 0]) < half * 0.25)]
    if len(s) > 20: keel[i] = np.percentile(s[:, 1], 2)
ok = ~np.isnan(keel); keel = np.interp(mids, mids[ok], keel[ok])
keel = np.convolve(np.pad(keel, 2, mode='edge'), np.ones(5) / 5, mode='valid')
lo = int(np.argmin(keel[: int(NB * 0.75)]))  # the lowest point, aft of the bow's rise
drop = np.where(np.arange(NB) < lo, keel[lo] - keel, 0.0)
p[:, 1] += np.interp(p[:, 2], mids, drop)
# ── 2. scale, centre, the flat bottom on KEEL ──
k = LENGTH / (z1 - z0)
p *= k
p[:, 0] -= (p[:, 0].max() + p[:, 0].min()) / 2
p[:, 1] += KEEL - keel[lo] * k
me.vertices.foreach_set('co', np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).astype(np.float32).ravel()); me.update()
print('pitch', PITCH, 'scale', round(k, 4), 'lowest at slice', lo, 'of', NB, 'stern lowered', round(-drop[0] * k, 3), 'm')

if '--levelled' in argv:  # the levelled source as it is, every face: to compare the game's model against
    bpy.ops.export_scene.gltf(filepath=opt('--levelled', ''), export_format='GLB', export_yup=True)
    sys.exit(0)
if '--measure' in argv:
    print('bbox', np.round(p.min(0), 3), np.round(p.max(0), 3))
    for zc in np.arange(np.floor(p[:, 2].min() * 10) / 10, p[:, 2].max(), 0.1):
        s = p[np.abs(p[:, 2] - zc) < 0.05]
        if not len(s): continue
        row = []
        for x0 in (0.0, 0.2, 0.3, 0.38, 0.45):
            q = s[np.abs(np.abs(s[:, 0]) - x0) < 0.03]
            row.append('%5.2f/%5.2f' % (q[:, 1].max(), q[:, 1].min()) if len(q) else '    -     ')
        print('z %5.2f half beam %.2f  at x 0, .2, .3, .38, .45 top/bottom: %s' % (zc, np.abs(s[:, 0]).max(), ' '.join(row)))
    sys.exit(0)

# ── weld: the source splits its vertices at every texture seam (the UVs stay on the corners) ──
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
bm.to_mesh(me); bm.free(); me.update()

# ── 3. the bars split off; the stern rebuilt ──
# Every face over the cowl's top between BAR_Z is the bars. Aft of the bow the generator's hull falls apart: from just
# behind the hood its side opens into a slot between the hull's lip and the rail, the rail peels off at the back as a
# loose strip, and the rear deck and transom are shards over a tangle of half-formed fittings. So aft of ZL everything
# but the hood's console (CONSOLE) and the seat (its own piece) is left out and the hull is lofted instead: its section
# at ZL (the last whole one) carried aft, easing over BLEND m into a clean deck (DECK: the rail's top, the gunwale, the
# footwells at the rider's boots, the seat's base), then straight to a flat transom at ZT over a dark ride plate and the
# jet's nozzle reaching to the 3.1 m length. The loft starts OVERLAP inside the kept hull, so their seam never opens.
ZL, ZT, BLEND, OVERLAP, INSET = 0.05, -1.43, 0.32, 0.03, 0.004
CONSOLE = (0.40, 0.25, -0.42)          # kept aft of ZL: |x| under this, y over this, z over this (the hood's rear and sides)
DECK = [(0.612, 0.405), (0.585, 0.415), (0.545, 0.395), (0.515, 0.345), (0.495, 0.300), (0.330, 0.290), (0.280, 0.300),
        (0.262, 0.330), (0.255, 0.420), (0.200, 0.430), (0.0, 0.430)]   # the clean deck, right half, from the rail's top in
RIDE = (0.26, 0.12, -0.2, -0.165)    # the ride plate: half width, how far it reaches aft of the transom, its bottom, top
NOZZLE = (0.075, 0.10, -0.08)          # the nozzle: radius, how far aft of the transom, its centre's height
MIN_PIECE = 300                        # pieces of the source smaller than this (loose shards) are left out
DARK_ALL = 85                          # a face is dark only where this percentile of the texture under it is (an edge goes to the deck, whose paint darkens with the texture, so no light shard of unpainted texture shows along a dark band)
part = []
for f in me.polygons:
    vs = [game_xyz(me.vertices[i].co) for i in f.vertices]
    part.append(1 if all(v[1] > BAR_CUT and BAR_Z[0] < v[2] < BAR_Z[1] for v in vs) else 0)
bars = ob.copy(); bars.data = me.copy(); bpy.context.scene.collection.objects.link(bars)
for o, keep in ((ob, 0), (bars, 1)):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if part[f.index] != keep], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
ob.name, ob.data.name, bars.name, bars.data.name = 'Hull', 'hull', 'Bars', 'bars'

def pieces(bm):  # the connected pieces of a bmesh's faces, largest first
    bm.faces.ensure_lookup_table(); seen = np.zeros(len(bm.faces), bool); out = []
    for f in bm.faces:
        if seen[f.index]: continue
        stack, got = [f], []; seen[f.index] = True
        while stack:
            g = stack.pop(); got.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if not seen[h.index]: seen[h.index] = True; stack.append(h)
        out.append(got)
    return sorted(out, key=len, reverse=True)

# the hull's texture (step 5 below lifts it), read here to give the loft its colours
img = src_img.copy(); img.name = 'craft'; img.scale(TEX, TEX)
px = np.array(img.pixels[:], dtype=np.float32).reshape(TEX, TEX, 4)
lum = px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
lift = 1.0 / max(0.5, float(np.percentile(lum[lum > LIGHT], 80)))
px[..., :3] = np.clip(px[..., :3] * lift, 0, 1)
img.pixels[:] = px.ravel()
lum = np.clip(lum * lift, 0, 1)
print('texture lift', round(lift, 3))
def lum_at(uv): return float(lum[min(TEX - 1, max(0, int(uv[1] * TEX))), min(TEX - 1, max(0, int(uv[0] * TEX)))])

# the hull's pieces: the loose shards left out, the seat (the largest piece but the hull) kept whole
bm = bmesh.new(); bm.from_mesh(me); pc = pieces(bm)
seat = set(pc[1]); drop = set(i for p in pc if len(p) < MIN_PIECE for i in p)
sv = np.array([game_xyz(v.co) for f in bm.faces if f.index in seat for v in f.verts])
print('pieces', len(pc), 'left out', len(drop), 'faces; seat z', np.round(sv[:, 2].min(), 2), np.round(sv[:, 2].max(), 2), 'y', np.round(sv[:, 1].min(), 2), np.round(sv[:, 1].max(), 2))
# the section at ZL and the UVs under it, before anything is cut
from mathutils.bvhtree import BVHTree
from mathutils import geometry
bmt = bm.copy(); bmesh.ops.delete(bmt, geom=[f for f in bmt.faces if f.index in drop], context='FACES')
bmesh.ops.triangulate(bmt, faces=bmt.faces[:]); bmt.faces.ensure_lookup_table()
uvl = bmt.loops.layers.uv.active
bvh = BVHTree.FromBMesh(bmt)
def uv_near(g):  # the texture coordinate on the source surface nearest a game-frame point
    loc, nrm, fi, d = bvh.find_nearest(Vector((g[0], -g[2], g[1])))
    f = bmt.faces[fi]; a, b, c = (l.vert.co for l in f.loops); ua, ub, uc = (Vector((*l[uvl].uv, 0)) for l in f.loops)
    w = geometry.barycentric_transform(loc, a, b, c, ua, ub, uc)
    return (w.x, w.y)
cut = bmt.copy()
r = bmesh.ops.bisect_plane(cut, geom=cut.verts[:] + cut.edges[:] + cut.faces[:], dist=1e-6, plane_co=(0, -ZL, 0), plane_no=(0, 1, 0))
seg = np.array([(e.verts[0].co.x, e.verts[0].co.z, e.verts[1].co.x, e.verts[1].co.z) for e in r['geom_cut']
                if isinstance(e, bmesh.types.BMEdge) and all(abs(v.co.y + ZL) < 1e-4 for v in e.verts)])
cut.free()
seg = np.concatenate([seg, seg * np.array([-1, 1, -1, 1])])   # both sides: the loft is made symmetric
def envelope(th, c):  # the section's outermost point along each ray from c (x, y) at angles th
    d = np.stack([np.cos(th), np.sin(th)], 1); A, E = seg[:, :2], seg[:, 2:] - seg[:, :2]
    den = -d[:, None, 0] * E[None, :, 1] + d[:, None, 1] * E[None, :, 0]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    w = A[None] - np.array(c)
    t = (-w[..., 0] * E[None, :, 1] + w[..., 1] * E[None, :, 0]) / den
    u = (d[:, None, 0] * w[..., 1] - d[:, None, 1] * w[..., 0]) / den
    t = np.where((u >= 0) & (u <= 1) & (t > 0), t, 0).max(1)
    return np.stack([c[0] + t * d[:, 0], c[1] + t * d[:, 1]], 1)
# the section at ZL, right half: the hull from the keel round to the rail's top (rays from inside the hull), then the
# hood's shoulder up to where it meets the console (rays from lower down, so the console behind does not count)
lower = envelope(np.radians(np.arange(-90, 24.01, 2)), (0.0, 0.1))
upper = envelope(np.radians(np.arange(30, 71, 2.5)), (0.25, 0.25))
upper = upper[(upper[:, 0] > CONSOLE[0]) & (upper[:, 1] > DECK[0][1])]
front_top = np.concatenate([upper, [[CONSOLE[0], upper[-1, 1] - 0.02], [0.30, 0.44], [0.20, 0.43], [0.0, 0.43]]])
print('section at ZL: keel', np.round(lower[0], 3), 'rail top', np.round(lower[-1], 3), 'shoulder', np.round(upper.max(0), 3))
def resample(pl, n):  # n points evenly along a polyline
    pl = np.asarray(pl, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pl, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n); return np.stack([np.interp(t, s, pl[:, 0]), np.interp(t, s, pl[:, 1])], 1)
NL, NT = 40, 22
low = resample(lower, NL)
top_front = resample(np.concatenate([lower[-1:], front_top]), NT)
top_deck = resample(np.concatenate([lower[-1:], DECK]), NT)
def section(z):  # the right half's points at z, keel to the top's centre
    s = min(1.0, max(0.0, (ZL - z) / BLEND)); s = s * s * (3 - 2 * s)
    return np.concatenate([low, (1 - s) * top_front[1:] + s * top_deck[1:]])
# the colour of each point round the section, from the source just ahead of ZL: the rail and the dark trim keep theirs
ref = section(ZL)
uvs = [uv_near((x, y, ZL + 0.01)) for x, y in ref]
dark = [lum_at(u) <= LIGHT for u in uvs]
light_uv = max(uvs, key=lum_at); dark_uv = min(uvs, key=lum_at)
# each part of the section takes one plain colour along the loft: the dark under the rail and trim; the hull side the
# shade most of its points have (carried point by point, the texture's small marks would run its whole length as streaks);
# the deck plain light (its detail belonged to the shoulder it replaces)
side = [lum_at(u) for u, dk in zip(uvs[:NL], dark[:NL]) if not dk]
side_uv = min((u for u, dk in zip(uvs[:NL], dark[:NL]) if not dk), key=lambda u: abs(lum_at(u) - float(np.median(side))))
uvs = [dark_uv if dk else side_uv if i < NL else light_uv for i, (u, dk) in enumerate(zip(uvs, dark))]
print('loft colours: dark points', sum(dark), 'of', len(dark), 'light', np.round(lum_at(light_uv), 2), 'dark', np.round(lum_at(dark_uv), 2))

# cut the source: aft of ZL only the console and the seat are kept, and nowhere a loose shard
# (cut along planes, so every cut edge is straight: the hull ahead of ZL; the console's box aft of it; the seat whole)
bm.faces.ensure_lookup_table()
seat_bm = bm.copy(); seat_bm.faces.ensure_lookup_table()
bmesh.ops.delete(seat_bm, geom=[f for f in seat_bm.faces if f.index not in seat], context='FACES')
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in seat or f.index in drop], context='FACES')
def slab(src, planes):  # a copy with the far side of each (point, normal) plane in the game's frame cleared
    b = src.copy()
    for (x, y, z), (nx, ny, nz) in planes:
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-6, plane_co=(x, -z, y), plane_no=(nx, -nz, ny), clear_outer=True)
    return b
cx, cy, cz = CONSOLE
fore = slab(bm, [((0, 0, ZL), (0, 0, -1))])
box_ = slab(bm, [((0, 0, ZL), (0, 0, 1)), ((0, 0, cz), (0, 0, -1)), ((0, cy, 0), (0, -1, 0)), ((cx, 0, 0), (1, 0, 0)), ((-cx, 0, 0), (-1, 0, 0))])
n0 = len(bm.faces); bm.free(); bmt.free()
me.clear_geometry(); out = bmesh.new()
for b in (fore, box_, seat_bm):
    t = bpy.data.meshes.new('t'); b.to_mesh(t); b.free(); out.from_mesh(t); bpy.data.meshes.remove(t)
bmesh.ops.remove_doubles(out, verts=[v for v in out.verts if abs(-v.co.y - ZL) < 1e-4], dist=1e-5)
bmesh.ops.delete(out, geom=[v for v in out.verts if not v.link_faces], context='VERTS')
print('source faces', n0, 'kept', len(out.faces))
out.to_mesh(me); out.free(); me.update()

# ── 4. smoothed once, collapsed to the budget (mirrored across, as the craft is) ──
def decimate(o, tris):
    n = sum(len(f.vertices) - 2 for f in o.data.polygons)
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = PRESMOOTH
    select_only([o], o); bpy.ops.object.modifier_apply(modifier=s.name)
    m = o.modifiers.new('d', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, tris / n); m.use_collapse_triangulate = True
    m.use_symmetry = True; m.symmetry_axis = 'X'
    select_only([o], o); bpy.ops.object.modifier_apply(modifier=m.name)
    return n, sum(len(f.vertices) - 2 for f in o.data.polygons)

# ── materials by the texture under each face ──
def mat(name, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough; bsdf.inputs['Metallic'].default_value = 0.0
    return m
deck_m, dark_m = mat('deck', 0.35), mat('dark', 0.6)

# the loft: rings of the section from OVERLAP inside the kept hull to the transom, both halves, then the transom, the
# ride plate and the nozzle. Its faces carry their material and UVs already.
zs = [ZL + OVERLAP, ZL] + list(np.arange(ZL - 0.064, ZL - BLEND - 1e-6, -0.064)) + [ZL - BLEND, ZT]
zs = sorted(set(round(float(z), 4) for z in zs), reverse=True)
lb = bmesh.new(); luv = lb.loops.layers.uv.new('UVMap')
def gv(x, y, z): return lb.verts.new((x, -z, y))
def ring_pts(z):
    h = section(z)
    if z > ZL:  # inside the kept hull: a little in from its surface
        n = np.gradient(h, axis=0); n = np.stack([n[:, 1], -n[:, 0]], 1); n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]
        h = h - n * INSET
    return np.concatenate([h[::-1] * [-1, 1], h[1:]])   # left half top to keel, then right half keel to top
NH = len(ref)
ring_uv = [uvs[NH - 1 - i] for i in range(NH)] + uvs[1:]
ring_dk = [dark[NH - 1 - i] for i in range(NH)] + dark[1:]
# the traction mats: the footwells' floors and the rear deck dark once the deck has eased in (and the transom dark):
# besides being what the real craft wear, they keep the chase camera's view of the stern from being one big sheet of
# the racer's colour, whose shading flickering in the chop read as red flashes (the flash sweep's Red Reach race)
mat_pt = [i >= NL and ((x < 0.52 and y < 0.36) or x < 0.256) for i, (x, y) in enumerate(np.concatenate([low, top_deck[1:]]))]
ring_mat = [mat_pt[NH - 1 - i] for i in range(NH)] + mat_pt[1:]
MAT_Z = ZL - 0.6 * BLEND
rings = [[gv(x, y, z) for x, y in ring_pts(z)] for z in zs]
def face(vs, uv, m):
    f = lb.faces.new(vs); f.material_index = m
    for l, u in zip(f.loops, uv): l[luv].uv = u
    return f
for (a, b), za in zip(zip(rings[:-1], rings[1:]), zs):
    for i in range(len(a) - 1):
        m = 1 if (ring_dk[i] and ring_dk[i + 1]) or (ring_mat[i] and ring_mat[i + 1] and za <= MAT_Z + 1e-6) else 0
        u0, u1 = (dark_uv, dark_uv) if m and not (ring_dk[i] and ring_dk[i + 1]) else (ring_uv[i], ring_uv[i + 1])
        face([a[i], a[i + 1], b[i + 1], b[i]], [u0, u1, u1, u0], m)
# the transom: the last ring closed, flat, dark
face(rings[-1][::-1], [dark_uv] * len(rings[-1]), 1)
def box(x0, x1, y0, y1, z0, z1, uv, m):
    v = [gv(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        face([v[i] for i in q], [uv] * 4, m)
hw, reach, rb, rt = RIDE
box(-hw, hw, rb, rt, ZT - reach, ZT + 0.25, dark_uv, 1)
nr, nreach, ny = NOZZLE; K = 16
cz = [ZT + 0.02, ZT - nreach]
cr = [[gv(nr * math.cos(2 * math.pi * k / K), ny + nr * math.sin(2 * math.pi * k / K), z) for k in range(K)] for z in cz]
for k in range(K):
    face([cr[0][k], cr[0][(k + 1) % K], cr[1][(k + 1) % K], cr[1][k]], [dark_uv] * 4, 1)
face(cr[1][::-1], [dark_uv] * K, 1)
bmesh.ops.recalc_face_normals(lb, faces=lb.faces[:])
loft_me = bpy.data.meshes.new('loft'); lb.to_mesh(loft_me); lb.free()
loft = bpy.data.objects.new('loft', loft_me); bpy.context.scene.collection.objects.link(loft)
loft_me.materials.append(deck_m); loft_me.materials.append(dark_m)
loft_tris = sum(len(f.vertices) - 2 for f in loft_me.polygons)
print('loft', len(zs), 'rings of', len(rings[0]), 'points,', loft_tris, 'triangles')

print('hull tris', decimate(ob, TRIS - BARS_TRIS - loft_tris), 'bars tris', decimate(bars, BARS_TRIS))
for o in (ob, bars, loft):
    select_only([o], o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(SMOOTH))
counts = {}
for o in (ob, bars):
    md = o.data; uv = md.uv_layers.active.data
    md.materials.clear(); md.materials.append(deck_m); md.materials.append(dark_m)
    idx = []
    for f in md.polygons:
        us = [uv[l].uv for l in range(f.loop_start, f.loop_start + f.loop_total)]
        c = sum((Vector(u) for u in us), Vector((0, 0))) / len(us)
        samples = [c] + [c.lerp(Vector(u), k) for u in us for k in (0.35, 0.7, 0.95)]
        v = np.percentile([lum[min(TEX - 1, max(0, int(s.y * TEX))), min(TEX - 1, max(0, int(s.x * TEX)))] for s in samples], DARK_ALL)
        idx.append(0 if v > LIGHT else 1)
    md.polygons.foreach_set('material_index', idx)
    counts[o.name] = (idx.count(0), idx.count(1))
print('faces deck/dark', counts)
# the loft joins the hull (one primitive per material still)
loft.data.uv_layers[0].name = ob.data.uv_layers.active.name
select_only([ob, loft], ob); bpy.ops.object.join()

# ── the bars' node: its origin on the steering column, where view.c turns it ──
bp = np.array([game_xyz(v.co) for v in bars.data.vertices])
gc = bp[(bp[:, 0] > 0.3) & (bp[:, 0] < 0.45)].mean(0)  # the right grip (the bars are symmetric)
# the column under the middle of the bars, 4 cm ahead of the grips: the grips swing round it with the steering
piv = np.array([0.0, bp[:, 1].min(), gc[2] + 0.04])
print('bars pivot', np.round(piv, 3), 'grip', np.round(gc, 3), 'grip from pivot', np.round(gc - piv, 3))
pb = Vector((piv[0], -piv[2], piv[1]))
bars.data.transform(Matrix.Translation(-pb)); bars.location = pb

# ── export ──
for o in (ob, bars): o.data.validate(clean_customdata=False)
select_only([ob, bars], ob)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_texcoords=True,
                          export_normals=True, export_tangents=False, export_materials='EXPORT', export_image_format='JPEG',
                          export_jpeg_quality=88, export_extras=False, export_apply=True, export_animations=False)
tot = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in (ob, bars))
hp = np.array([game_xyz(v.co) for v in ob.data.vertices])
print('wrote', OUT, tot, 'triangles,', os.path.getsize(OUT), 'bytes; hull z', np.round(hp[:, 2].min(), 3), np.round(hp[:, 2].max(), 3), 'bottom', np.round(hp[:, 1].min(), 3))
