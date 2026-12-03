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
#      the seat are kept and the stern is built in the same lines as the bow (ZL, STERN below): rounded sections, the
#      side flaring and tumbling home, a strake, the thin round rail, the gunwale's lip over sculpted footwells, the
#      seat's pedestal rising into a rear cowl, tapering in plan to a narrower transom whose corners round off, the
#      rail swept round them and across the back, over a ride plate and the jet's nozzle; subdivided once and collapsed
#      to LOFT_TRIS. Loose shards of the source are left out.
#   4. smoothed once and collapsed to TRIS triangles (hard edges over SMOOTH degrees kept), the source UVs kept. Each
#      face then takes a material by the texture under it: the light body "deck" (paint() gives it the racer's colour;
#      the texture multiplies it, so the moulded detail and the black rails stay), the dark seat, rails and trim "dark"
#      (only where nearly all the texture under the face is dark, so no unpainted light shard shows along a dark band).
#      The stern joins the hull with its own plain colours (the texture's shades of its bottom, side, body and rail).
#      One primitive per material.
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
TRIS = 19200         # about two and a half times the first hull's 7940: at 8000 the collapse folds the hood into shards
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
# but the hood's console (CONSOLE) and the seat (its own piece) is left out and the stern is built instead (STERN below):
# the hull's section at ZL (the last whole one) eased over BLEND m into sections drawn as rounded outlines (each corner
# a fillet), lofted aft to a narrower transom at ZT whose corners round in plan, the rail and the hull's sides swept
# round them and across the back; then subdivided once and collapsed to its own budget. The loft starts OVERLAP inside
# the kept hull, so their seam never opens.
ZL, ZT, BLEND, OVERLAP, INSET = 0.05, -1.43, 0.32, 0.03, 0.004
CONSOLE = (0.40, 0.25, -0.42)          # kept aft of ZL: |x| under this, y over this, z over this (the hood's rear and sides)
LOFT_TRIS = 5000                       # the stern's share of TRIS
RIDE = (0.22, 0.12, -0.2, -0.17)       # the ride plate: half width, how far it reaches aft of the transom, its bottom, top
NOZZLE = (0.07, 0.10, -0.085)          # the nozzle: radius, how far aft of the transom, its centre's height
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
def cut_at(zc):  # the source's section at zc: its edges (x0, y0, x1, y1), both sides (the stern is made symmetric)
    cut = bmt.copy()
    r = bmesh.ops.bisect_plane(cut, geom=cut.verts[:] + cut.edges[:] + cut.faces[:], dist=1e-6, plane_co=(0, -zc, 0), plane_no=(0, 1, 0))
    seg = np.array([(e.verts[0].co.x, e.verts[0].co.z, e.verts[1].co.x, e.verts[1].co.z) for e in r['geom_cut']
                    if isinstance(e, bmesh.types.BMEdge) and all(abs(v.co.y + zc) < 1e-4 for v in e.verts)])
    cut.free()
    return np.concatenate([seg, seg * np.array([-1, 1, -1, 1])])
def envelope(th, c, seg):  # the section's outermost point along each ray from c (x, y) at angles th
    d = np.stack([np.cos(th), np.sin(th)], 1); A, E = seg[:, :2], seg[:, 2:] - seg[:, :2]
    den = -d[:, None, 0] * E[None, :, 1] + d[:, None, 1] * E[None, :, 0]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    w = A[None] - np.array(c)
    t = (-w[..., 0] * E[None, :, 1] + w[..., 1] * E[None, :, 0]) / den
    u = (d[:, None, 0] * w[..., 1] - d[:, None, 1] * w[..., 0]) / den
    t = np.where((u >= 0) & (u <= 1) & (t > 0), t, 0).max(1)
    return np.stack([c[0] + t * d[:, 0], c[1] + t * d[:, 1]], 1)
# the section at ZL, right half: the hull from the keel round to the rail's top (rays from inside the hull), then the
# hood's shoulder up to where it meets the console (rays from lower down, so the console behind does not count)
seg = cut_at(ZL)
LOW_RAYS = np.radians(np.arange(-90, 30.01, 1))
lower = envelope(LOW_RAYS, (0.0, 0.1), seg)
upper = envelope(np.radians(np.arange(30, 71, 2.5)), (0.25, 0.25), seg)
upper = upper[(upper[:, 0] > CONSOLE[0]) & (upper[:, 1] > lower[-1, 1] + 0.01)]
front = np.concatenate([lower, upper, [[CONSOLE[0], upper[-1, 1] - 0.02], [0.30, 0.44], [0.20, 0.43], [0.0, 0.43]]])
# how the hull's side runs on at ZL (per metre aft, from its section 8 cm ahead), so the loft carries on its taper
# instead of leaving it at a crease
_run = (lower - envelope(LOW_RAYS, (0.0, 0.1), cut_at(ZL + 0.08))) / 0.08
_run = np.stack([np.convolve(np.pad(_run[:, k], 7, mode='edge'), np.ones(15) / 15, mode='valid') for k in (0, 1)], 1)   # (its small waves left out)
front_run = np.concatenate([np.clip(_run, -0.3, 0.3), np.zeros((len(front) - len(lower), 2))])
print('the side runs on at ZL: x per metre', np.round(front_run[60:121:10, 0], 2))
# its small waves (the source's notch at the chine) smoothed out over the loft's first 6 cm
front_smooth = front.copy()
front_smooth[1:len(lower) - 1] = np.stack([np.convolve(np.pad(lower[:, k], 4, mode='edge'), np.ones(9) / 9, mode='valid') for k in (0, 1)], 1)[1:-1]
# its colours, from the source just ahead of ZL: the rail is the dark band round its outside
f_lum = np.array([lum_at(uv_near((x, y, ZL + 0.01))) for x, y in front])
band = [i for i, (x, y) in enumerate(front) if f_lum[i] <= LIGHT and x > 0.5 and 0.15 < y < 0.6]
assert band, 'the rail is dark at ZL'
F_RB, F_RT = min(band), max(band)                    # the rail's bottom and top round the section
F_CH = int(np.argmax(np.where(front[:, 1] < 0.03, front[:, 0], -1)))   # the chine: the bottom's outermost point
print('section at ZL: keel', np.round(front[0], 3), 'chine', np.round(front[F_CH], 3), 'rail', np.round(front[F_RB], 3), 'to', np.round(front[F_RT], 3),
      'out to', np.round(front[F_RB:F_RT + 1, 0].max(), 3), 'shoulder', np.round(upper.max(0), 3))
def resample_at(pl, frac, vals=None):  # points along a polyline at these fractions of its length (or values carried on it)
    pl = np.asarray(pl, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pl, axis=0), axis=1))])
    v = pl if vals is None else np.asarray(vals, float)
    t = np.asarray(frac) * s[-1]; return np.stack([np.interp(t, s, v[:, 0]), np.interp(t, s, v[:, 1])], 1)
def fractions(pl):
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.asarray(pl, float), axis=0), axis=1))]); return s / max(s[-1], 1e-9)
# the plain colours the stern takes (one a part: the texture's small marks, carried along a loft, run as streaks): the
# light body, the dark of the rail, and the hull side's own shade (the one most of its points have)
uvs = [uv_near((x, y, ZL + 0.01)) for x, y in front]
light_uv = max(uvs, key=lum_at); dark_uv = min(uvs, key=lum_at)
def shade_uv(part):  # the uv whose shade is the median of the part's light points
    ls = [lum_at(u) for u in part if lum_at(u) > LIGHT]
    return min((u for u in part if lum_at(u) > LIGHT), key=lambda u: abs(lum_at(u) - float(np.median(ls))))
bottom_uv, side_uv = shade_uv(uvs[:F_CH]), shade_uv(uvs[F_CH:F_RB])   # the bottom's shade, the side's (lighter)
print('stern colours: light', np.round(lum_at(light_uv), 2), 'side', np.round(lum_at(side_uv), 2), 'bottom', np.round(lum_at(bottom_uv), 2), 'dark', np.round(lum_at(dark_uv), 2))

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

# ── the stern ──
# Its sections (right half) are rounded outlines: control points whose corners are filleted (a radius, ARC segments an
# arc), so every section has the same points in the same order and the loft between two is quads. A section has three
# parts: the bottom (the kept hull's own V from the keel to just short of the chine, narrowed with the hull), the
# topsides (the chine rounded, the side flaring up with a strake, the rail's round bumper, the upper side tumbling home
# to the gunwale's lip, the lip rounded over into the footwell) and the deck inside the lip (the footwell's wall, its
# floor, the pedestal under the seat that rises behind it into the rear cowl, crowned to the centre line). Along the
# side a section is a plane across the craft; from ZC the topsides sweep round the transom's corner in plan (every
# point at its own inset from the rail's outside, the rail's radius CORNER) and on across the back, the bottom and the
# deck closing in a ring at each step of the corner; the back is a grid between the bottom's last ring, the deck's last
# ring and the corner's last row. From ZL the kept hull's own section eases into these over BLEND.
CORNER = 0.22                  # the corner's radius in plan at the rail's outside: the transom half as wide as the hull
ZC = ZT + CORNER               # where the corner starts
ARC, KC = 3, 8                 # segments a fillet; steps round the corner
MAT_Z = ZL - 0.6 * BLEND       # the traction mats from here aft
F_W = float(front[F_RB:F_RT + 1, 0].max())   # the rail's outside at ZL
F_CHX, F_CHY = front[F_CH]
F_RAIL = (float(front[F_RB, 1]), float(front[F_RT, 1]))

def ease(z, z0, z1):  # 0 ahead of z0, 1 aft of z1, smooth between (z falls aft)
    t = min(1.0, max(0.0, (z0 - z) / (z0 - z1))); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def lin(z, z0, z1): return min(1.0, max(0.0, (z0 - z) / (z0 - z1)))

def fillet(P, R, NE):
    """the outline through control points P, each inner corner rounded to radius R[i] in ARC segments, each straight
    in NE[i]; returns the points and each point's place along the control outline (i on corner i, i..i+1 between)"""
    P = np.asarray(P, float); k = len(P); arcs = [[(P[0], 0.0)]]
    for i in range(1, k - 1):
        V = P[i]; u = P[i - 1] - V; lu = np.linalg.norm(u); u = u / lu; w = P[i + 1] - V; lw = np.linalg.norm(w); w = w / lw
        ang = math.acos(min(1.0, max(-1.0, float(u @ w))))
        t = min(R[i] / math.tan(ang / 2), 0.45 * min(lu, lw)) if ang < math.pi - 1e-3 else 0.2 * min(lu, lw)
        if ang >= math.pi - 1e-3:
            arcs.append([(V + u * t * (1 - 2 * s), i + (s - 0.5) * 0.2) for s in np.linspace(0, 1, ARC + 1)]); continue
        r = t * math.tan(ang / 2); bis = (u + w) / np.linalg.norm(u + w); c = V + bis * (r / math.sin(ang / 2))
        p0, p1 = V + u * t, V + w * t
        a0 = math.atan2(p0[1] - c[1], p0[0] - c[0]); a1 = math.atan2(p1[1] - c[1], p1[0] - c[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        arcs.append([(c + r * np.array([math.cos(a0 + da * s), math.sin(a0 + da * s)]), i + (s - 0.5) * 0.2) for s in np.linspace(0, 1, ARC + 1)])
    arcs.append([(P[-1], float(k - 1))])
    pts, tag = [], []
    for i in range(k - 1):
        for p, g in arcs[i]: pts.append(p); tag.append(g)
        a, b = arcs[i][-1][0], arcs[i + 1][0][0]
        for s in np.linspace(0, 1, NE[i] + 1)[1:-1]: pts.append(a + (b - a) * s); tag.append(i + s)
    for p, g in arcs[-1]: pts.append(p); tag.append(g)
    return np.array(pts), np.array(tag)

# the bottom: the kept hull's V at ZL from the keel to C0, just short of its chine (the chine's round is the topsides')
_b = front[:F_CH + 1]; _L = float(np.sum(np.linalg.norm(np.diff(_b, axis=0), axis=1)))
BOT = resample_at(_b, np.linspace(0, 1 - 0.035 / _L, 13))
C0X, C0Y = BOT[-1]
def bottom(x_end, n):  # the bottom section, keel to C0, narrowed so C0 is at x_end
    b = BOT.copy(); b[:, 0] *= x_end / C0X; return resample_at(b, np.linspace(0, 1, n))

def side_pars(z):  # the topsides and deck along the side, at z
    s = ease(z, ZL, ZL - BLEND)
    return dict(
        W=F_W - 0.035 * ease(z, -0.2, -0.9) - 0.06 * ease(z, -0.7, ZC),             # the rail's outside: narrowing aft
        dc=(F_W - F_CHX) + 0.01 * ease(z, -0.5, ZC), yc=F_CHY,                         # the chine
        ys=mix(F_RAIL[0] - 0.03, 0.07, lin(z, ZL, ZC)), st=0.002 + 0.016 * ease(z, ZL, -0.45) + 0.022 * ease(z, -0.8, ZC),  # the strake
        dsr=0.045, yrb=mix(F_RAIL[0], 0.29, s) - 0.02 * ease(z, -0.4, ZC), yrt=mix(F_RAIL[1], 0.375, s) - 0.03 * ease(z, -0.4, ZC),  # the rail
        ylip=0.47 - 0.065 * ease(z, -0.85, ZC), dlo=0.08, dli=0.12, drop=0.035 - 0.01 * ease(z, -0.9, ZC),   # the lip
        yf=0.30 + 0.05 * ease(z, -0.95, ZC),                                            # the footwell's floor
        xp=mix(0.275, 0.19, ease(z, -1.02, -1.2)),                                     # the pedestal, then the cowl
        yp=0.425 + 0.05 * ease(z, -1.04, -1.17) - 0.01 * ease(z, -1.17, ZC), crown=0.012)
def back_pars():  # the same across the back: the transom raked a little, the lip down level with the rear deck
    p = side_pars(ZC)
    p.update(dc=0.04, st=0.003, dsr=0.035, dlo=0.05, dli=0.075, ylip=p['yf'] + 0.02, drop=0.012, xp=0.15, yp=p['yf'] + 0.035)
    return p

def topsides(p):  # (inset from the rail's outside, height) from C0 to the lip's inside, and each point's place
    dc, yc, dsr = p['dc'], p['yc'], p['dsr']
    ys, st = p['ys'], p['st']
    dsd = mix(dc, dsr, (ys - yc) / (p['yrb'] - yc))
    h = p['yrt'] - p['yrb']; rr = min(0.5 * h, dsr) * 0.9
    P = [(p['dC0'], C0Y), (dc, yc), (dsd, ys), (dsd - st, ys + 0.012), (dsr, p['yrb']), (0.0, p['yrb'] + 0.004), (0.0, p['yrt'] - 0.004),
         (dsr + 0.004, p['yrt']), (p['dlo'] - 0.012, p['ylip'] - 0.03), (p['dlo'] + 0.008, p['ylip']), (p['dli'] - 0.004, p['ylip'] - 0.004),
         (p['dli'], p['ylip'] - p['drop'])]
    R = [0, 0.03, 0.006, 0.006, 0.008, rr, rr, 0.008, 0.05, 0.018, 0.012, 0]
    NE = [1, 3, 1, 3, 1, 2, 1, 2, 1, 1, 1]
    return fillet(P, R, NE)
RAIL_TAGS = (4.0, 7.0)          # the rail's part of the topsides' outline (from under it to its top)
def deck(p, x_li, y_li):  # (x, height) from the lip's inside to the centre line
    P = [(x_li, y_li), (x_li - 0.025, p['yf']), (p['xp'] + 0.05, p['yf'] + 0.006), (p['xp'], p['yp']), (0.0, p['yp'] + p['crown'])]
    return fillet(P, [0, 0.035, 0.03, 0.05, 0], [2, 4, 2, 4])

def with_c0(p):  # C0's inset: the bottom's end, narrowed with the hull
    p['dC0'] = p['dc'] + (F_CHX - C0X); return p
TS0, TS_TAG = topsides(with_c0(side_pars(ZL)))
DK0, DK_TAG = deck(side_pars(ZL), 0.4, 0.4)
NBD = len(DK0)                   # the bottom's points: as many as the deck's, so the back's grid joins them column by column
NTS = len(TS0)
print('stern sections: bottom', NBD, 'topsides', NTS, 'deck', NBD, 'points')

def side_ring(z):  # (x, y) right half keel to centre, planar at z
    p = with_c0(side_pars(z)); W = p['W']
    ts, _ = topsides(p); ts = np.stack([W - ts[:, 0], ts[:, 1]], 1)
    bt = bottom(ts[0, 0], NBD)
    dk, _ = deck(p, ts[-1, 0], ts[-1, 1])
    return np.concatenate([bt, ts[1:], dk[1:]])
I_C0 = NBD - 1
I_RB = I_C0 + int(np.argmax(TS_TAG >= RAIL_TAGS[0])); I_RT = I_C0 + int(np.nonzero(TS_TAG <= RAIL_TAGS[1])[0].max())
def blended_ring(z):  # along the side: the kept hull's section at ZL easing into the drawn one
    r = side_ring(z); s = ease(z, ZL, ZL - BLEND)
    if s >= 1: return r
    f = np.empty_like(r)
    for (a, b), (fa, fb) in zip(((0, I_C0), (I_C0, I_RB), (I_RB, I_RT), (I_RT, len(r) - 1)), ((0, F_CH), (F_CH, F_RB), (F_RB, F_RT), (F_RT, len(front) - 1))):
        fr = fractions(r[a:b + 1]); src = front_smooth if z < ZL - 0.06 else front if z >= ZL else front + (front_smooth - front) * ease(z, ZL, ZL - 0.06)
        f[a:b + 1] = resample_at(src[fa:fb + 1], fr) + resample_at(src[fa:fb + 1], fr, front_run[fa:fb + 1]) * (ZL - z)
    if z > ZL:  # inside the kept hull: a little in from its surface
        n = np.gradient(f, axis=0); n = np.stack([n[:, 1], -n[:, 0]], 1); n /= np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]
        f = f - n * INSET
    return (1 - s) * f + s * r

# the regions: 0 the light body, 1 dark (the rail, the transom), 2 the bottom's shade, 3 the traction mats (dark),
# 4 the side's shade (as the kept hull's texture has them)
def ts_region(g): return 1 if RAIL_TAGS[0] <= g <= RAIL_TAGS[1] or 2 < g < 3 else 2 if g < 1 else 4 if g < RAIL_TAGS[0] else 0   # (2 to 3: the strake's underside, dark)
SEG = [ts_region((TS_TAG[i] + TS_TAG[i + 1]) / 2) for i in range(NTS - 1)]
# the traction mats: the footwells' floors (corner 1 to corner 2) and the pedestal's top (past corner 3), so the dark seat
# runs on over the rear cowl as its grab pad; the cowl's sides and the lips stay the racer's colour. Besides being what
# real craft wear, they keep the chase camera's view of the stern from being one big sheet of the racer's colour, whose
# shading flickering in the chop read as red flashes (the flash sweep's Red Reach race)
DSEG = [3 if 0.95 < (DK_TAG[i] + DK_TAG[i + 1]) / 2 < 2.05 or (DK_TAG[i] + DK_TAG[i + 1]) / 2 > 3.0 else 0 for i in range(NBD - 1)]
def ring_regions(mats):
    return [2] * (NBD - 1) + SEG + [(m if mats else 0) for m in DSEG]

lb = bmesh.new()
def gv(x, y, z): return lb.verts.new((x, -z, y))
def quad(vs, m): f = lb.faces.new(vs); f.material_index = m; return f
rings, ring_z = [], []
zs = [ZL + OVERLAP, ZL] + list(np.arange(ZL - 0.04, ZL - BLEND, -0.04)) + list(np.arange(ZL - BLEND, ZC + 0.03, -0.05)) + [ZC]
zs = sorted(set(round(float(z), 4) for z in zs), reverse=True)
for z in zs:
    rings.append([gv(x, y, z) for x, y in blended_ring(z)]); ring_z.append(z)
# round the corner: every point of the topsides on its own arc about (W - CORNER, ZC), its inset easing to the back's
pz, pb = with_c0(side_pars(ZC)), with_c0(back_pars())
ts_s, _ = topsides(pz); ts_b, _ = topsides(pb); Wc = pz['W']
corner_rows = []
for k in range(1, KC + 1):
    th = math.radians(90 * k / KC); e = k / KC; e = e * e * (3 - 2 * e)
    ts = (1 - e) * ts_s + e * ts_b
    rad = CORNER - ts[:, 0]
    tx, tz = Wc - CORNER + rad * math.cos(th), ZC - rad * math.sin(th)
    pp = {key: mix(pz[key], pb[key], e) for key in pz}
    bt = bottom(tx[0], NBD); bz = tz[0]
    dk, _ = deck(pp, tx[-1], ts[-1, 1]); dz = tz[-1]
    row = [gv(x, y, bz) for x, y in bt[:-1]] + [gv(x, y, z) for x, y, z in zip(tx, ts[:, 1], tz)] + [gv(x, y, dz) for x, y in dk[1:]]
    rings.append(row); ring_z.append(None)
    corner_rows.append((bt, (tx, ts[:, 1], tz), dk, bz, dz))
for a, (ra, rb) in enumerate(zip(rings[:-1], rings[1:])):
    za = ring_z[a]
    reg = ring_regions(za is None or za <= MAT_Z + 1e-6)
    for i in range(len(ra) - 1):
        quad([ra[i], ra[i + 1], rb[i + 1], rb[i]], reg[i])
# the back: rows of the topsides across it, from the corner's last row to the centre line, the bottom's last ring their
# foot and the deck's their head (below the rail it is the dark transom)
bt, (tx, ty, tz), dk, bz, dz = corner_rows[-1]
last = rings[-1]
grid = [[None] * NBD for _ in range(NTS)]
for j in range(NTS): grid[j][0] = last[NBD - 1 + j]
for m in range(NBD):
    grid[0][m] = last[NBD - 1 - m]
    grid[NTS - 1][m] = last[NBD - 1 + NTS - 1 + m]
jrb, jrt = I_RB - I_C0, I_RT - I_C0
yb = [bt[NBD - 1 - m][1] for m in range(NBD)]; xb = [bt[NBD - 1 - m][0] for m in range(NBD)]
yt = [dk[m][1] for m in range(NBD)]; xt = [dk[m][0] for m in range(NBD)]
for j in range(1, NTS - 1):
    for m in range(1, NBD):
        f = j / (NTS - 1)
        x = (1 - f) * xb[m] + f * xt[m] + (tx[j] - ((1 - f) * xb[0] + f * xt[0])) * (1 - m / (NBD - 1))
        if m == NBD - 1: x = 0.0
        y = ty[j]
        if j < jrb: y = yb[m] + (ty[j] - ty[0]) * (ty[jrb] - yb[m]) / (ty[jrb] - ty[0])
        elif j > jrt: y = ty[jrt] + (ty[j] - ty[jrt]) * (yt[m] - ty[jrt]) / (ty[-1] - ty[jrt])
        grid[j][m] = gv(x, y, tz[j])
for j in range(NTS - 1):
    reg = 1 if SEG[j] in (1, 2, 4) else 0
    for m in range(NBD - 1):
        quad([grid[j][m], grid[j][m + 1], grid[j + 1][m + 1], grid[j + 1][m]], reg)
# both halves
bmesh.ops.mirror(lb, geom=lb.verts[:] + lb.edges[:] + lb.faces[:], axis='X', merge_dist=1e-5)
bmesh.ops.remove_doubles(lb, verts=lb.verts[:], dist=1e-5)
bmesh.ops.recalc_face_normals(lb, faces=lb.faces[:])
loft_me = bpy.data.meshes.new('loft'); lb.to_mesh(loft_me); lb.free()
loft = bpy.data.objects.new('loft', loft_me); bpy.context.scene.collection.objects.link(loft)
for m in (deck_m, dark_m, deck_m, dark_m, deck_m): loft_me.materials.append(m)
n_cage = len(loft_me.polygons)
# subdivided once (the fillets and the corner round off further), then collapsed to its budget like the rest
sub = loft.modifiers.new('sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
select_only([loft], loft); bpy.ops.object.modifier_apply(modifier=sub.name)
loft_n = sum(len(f.vertices) - 2 for f in loft_me.polygons)
m = loft.modifiers.new('d', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, LOFT_TRIS / loft_n); m.use_collapse_triangulate = True
m.use_symmetry = True; m.symmetry_axis = 'X'
# (the borders between colours stay where they are, smooth lines: their vertices weigh 0 in the collapse's group, which
# leaves them; a collapse free to move them turned the hull's side shade into a ragged band along the chine)
vreg = [set() for _ in loft_me.vertices]
for f in loft_me.polygons:
    for v in f.vertices: vreg[v].add(f.material_index)
vg = loft.vertex_groups.new(name='free')
vg.add([i for i, r in enumerate(vreg) if len(r) == 1], 1.0, 'REPLACE'); vg.add([i for i, r in enumerate(vreg) if len(r) > 1], 0.0, 'REPLACE')
m.vertex_group = 'free'; m.vertex_group_factor = 1.0
select_only([loft], loft); bpy.ops.object.modifier_apply(modifier=m.name)
loft.vertex_groups.clear()
# each face one plain colour
REG_UV = [light_uv, dark_uv, bottom_uv, dark_uv, side_uv]
uvl = loft_me.uv_layers.new(name='UVMap')
idx = [f.material_index for f in loft_me.polygons]
for f in loft_me.polygons:
    for li in range(f.loop_start, f.loop_start + f.loop_total): uvl.data[li].uv = REG_UV[f.material_index]
loft_me.polygons.foreach_set('material_index', [(0, 1, 0, 1, 0)[i] for i in idx])
while len(loft_me.materials) > 2: loft_me.materials.pop()
# the ride plate (its aft corners rounded) and the jet's nozzle, under the transom
eb = bmesh.new(); euv = eb.loops.layers.uv.new('UVMap')
def ev(x, y, z): return eb.verts.new((x, -z, y))
def eface(vs):
    f = eb.faces.new(vs); f.material_index = 1
    for l in f.loops: l[euv].uv = dark_uv
hw, reach, rb, rt = RIDE
z_fore, z_aft = float(bz) + 0.25, ZT - reach
plan = [(hw, z_fore)] + [(hw - 0.05 + 0.05 * math.cos(a), z_aft + 0.05 - 0.05 * math.sin(a)) for a in np.linspace(0, math.pi / 2, 4)] + \
       [(-hw + 0.05 - 0.05 * math.cos(a), z_aft + 0.05 - 0.05 * math.sin(a)) for a in np.linspace(math.pi / 2, 0, 4)] + [(-hw, z_fore)]
lo = [ev(x, rb, z) for x, z in plan]; hi = [ev(x, rt, z) for x, z in plan]
for i in range(len(plan)):
    j = (i + 1) % len(plan); eface([lo[j], lo[i], hi[i], hi[j]])
eface(hi[:]); eface(lo[::-1])
nr, nreach, ny = NOZZLE; K = 16
cz = [float(bz) + 0.04, ZT - nreach]; rads = [nr, nr * 0.9]
cr = [[ev(r * math.cos(2 * math.pi * k / K), ny + r * math.sin(2 * math.pi * k / K), z) for k in range(K)] for z, r in zip(cz, rads)]
for k in range(K): eface([cr[0][k], cr[0][(k + 1) % K], cr[1][(k + 1) % K], cr[1][k]])
eface(cr[1][::-1])
bmesh.ops.recalc_face_normals(eb, faces=eb.faces[:])
ext_me = bpy.data.meshes.new('fittings'); eb.to_mesh(ext_me); eb.free()
ext = bpy.data.objects.new('fittings', ext_me); bpy.context.scene.collection.objects.link(ext)
ext_me.materials.append(deck_m); ext_me.materials.append(dark_m)
select_only([loft, ext], loft); bpy.ops.object.join()
loft_tris = sum(len(f.vertices) - 2 for f in loft_me.polygons)
print('stern', len(rings), 'rings and', NTS, 'rows across the back,', n_cage, 'cage faces,', loft_n, 'subdivided,', loft_tris, 'triangles with the fittings')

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
