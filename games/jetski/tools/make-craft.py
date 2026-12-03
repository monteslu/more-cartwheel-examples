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
#      origin is on the column, and the grips 0.354 m either side of it (rider.c reaches for them there). Under the stern
#      the generator's half-formed fittings (a tangle where the jet and a boarding step would be) are left out.
#   4. smoothed once and collapsed to TRIS triangles (hard edges over SMOOTH degrees kept), the source UVs kept. Each face then takes a material by the
#      texture under it: the light body "deck" (paint() gives it the racer's colour; the texture multiplies it, so the
#      moulded detail and the black rails stay), the dark seat, rails and trim "dark". One primitive per material.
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
SMOOTH = float(os.environ.get('CRAFT_SMOOTH', '35'))         # degrees: an edge sharper than this stays hard in the normals
BAR_CUT, BAR_Z = 0.93, (-0.42, 0.34)   # the bars: over this height, between these z
STERN_Z, STERN_Y = -1.15, 0.06         # left out: faces aft of STERN_Z with their middle under STERN_Y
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

# ── 3. the bars split off, the stern's tangle left out ──
part = []
for f in me.polygons:
    vs = [game_xyz(me.vertices[i].co) for i in f.vertices]
    c = [sum(v[j] for v in vs) / len(vs) for j in range(3)]
    part.append(1 if all(v[1] > BAR_CUT and BAR_Z[0] < v[2] < BAR_Z[1] for v in vs) else 2 if c[2] < STERN_Z and c[1] < STERN_Y else 0)
print('stern faces left out', part.count(2))
bars = ob.copy(); bars.data = me.copy(); bpy.context.scene.collection.objects.link(bars)
for o, keep in ((ob, 0), (bars, 1)):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if part[f.index] != keep], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
ob.name, ob.data.name, bars.name, bars.data.name = 'Hull', 'hull', 'Bars', 'bars'

# ── 4. smoothed once, collapsed to the budget (mirrored across, as the craft is) ──
def decimate(o, tris):
    n = sum(len(f.vertices) - 2 for f in o.data.polygons)
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = PRESMOOTH
    select_only([o], o); bpy.ops.object.modifier_apply(modifier=s.name)
    m = o.modifiers.new('d', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, tris / n); m.use_collapse_triangulate = True
    m.use_symmetry = True; m.symmetry_axis = 'X'
    select_only([o], o); bpy.ops.object.modifier_apply(modifier=m.name)
    return n, sum(len(f.vertices) - 2 for f in o.data.polygons)
print('hull tris', decimate(ob, TRIS - BARS_TRIS), 'bars tris', decimate(bars, BARS_TRIS))
for o in (ob, bars):
    select_only([o], o)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(SMOOTH))

# ── 5. the texture: resampled, the light body lifted to white ──
img = src_img.copy(); img.name = 'craft'; img.scale(TEX, TEX)
px = np.array(img.pixels[:], dtype=np.float32).reshape(TEX, TEX, 4)
lum = px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
lift = 1.0 / max(0.5, float(np.percentile(lum[lum > LIGHT], 80)))
px[..., :3] = np.clip(px[..., :3] * lift, 0, 1)
img.pixels[:] = px.ravel()
lum = np.clip(lum * lift, 0, 1)
print('texture lift', round(lift, 3))

# ── materials by the texture under each face ──
def mat(name, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough; bsdf.inputs['Metallic'].default_value = 0.0
    return m
deck_m, dark_m = mat('deck', 0.35), mat('dark', 0.6)
counts = {}
for o in (ob, bars):
    md = o.data; uv = md.uv_layers.active.data
    md.materials.clear(); md.materials.append(deck_m); md.materials.append(dark_m)
    idx = []
    for f in md.polygons:
        us = [uv[l].uv for l in range(f.loop_start, f.loop_start + f.loop_total)]
        c = sum((Vector(u) for u in us), Vector((0, 0))) / len(us)
        samples = [c] + [c.lerp(Vector(u), 0.6) for u in us]
        v = np.mean([lum[min(TEX - 1, max(0, int(s.y * TEX))), min(TEX - 1, max(0, int(s.x * TEX)))] for s in samples])
        idx.append(0 if v > LIGHT else 1)
    md.polygons.foreach_set('material_index', idx)
    counts[o.name] = (idx.count(0), idx.count(1))
print('faces deck/dark', counts)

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
print('wrote', OUT, tot, 'triangles,', os.path.getsize(OUT), 'bytes')
