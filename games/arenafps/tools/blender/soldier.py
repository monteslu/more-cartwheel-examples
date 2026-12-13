# The armoured fighter, one per team colour: one skinned mesh with one material, on the full humanoid skeleton of the
# motion libraries the game's clips come from (Quaternius' Universal Animation Library mannequin, CC0: the pelvis,
# three spine joints, the neck and head, the shoulders, every finger joint, the toes; 65 bones), so the clips in
# anim/ual.glb (tools/blender/anims.py) retarget onto it at pack time (models/soldier_*.glb.cwimport).
#   blender -b --python soldier.py -- <models dir> <ual1 AL_Standard.fbx> <out/hold.json> [sheet dir]
# The body is the library's mannequin (CC0), decimated, worn as the fabric suit (matte); over it this script models the
# kit from shaped sections and primitives, with a flexible liner: the helmet with its brim, ear cups, wrap visor and crest, a face
# mask, the collar, the chest and back plates, the stomach plates and magazine pouches, the radio, the shoulder
# straps, the pack with its rolled mat and antenna, the belt with its pouches, the groin plate, pauldrons, elbow
# pads, bracers, gloves, thigh plates, a holster, knee pads, shin guards, boots with soles and toe caps, and the
# rifle, which rides the right hand where anims.py's hold puts it (its muzzle and stock are two extra bones,
# `rifle` and `muzzle`, that the game reads for the muzzle flash and the aim). Every piece takes its colour from one
# shared palette atlas (base colour, roughness and metal, glow maps), so a soldier draws as one primitive. The model
# faces -Y here (+Z in glTF) like the rig; the game turns it to face its yaw.
import bpy, bmesh, math, sys, os, json
from mathutils import Vector, Matrix, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

TEAMS = {'a': (0.15, 0.55, 1.0), 'b': (1.0, 0.25, 0.15)}
SCALE = 0.95  # the mannequin is 1.83 m; the soldier's eyes at the first person eye height (1.6 m)
BODY_RATIO = 0.42  # the mannequin's 13.7k triangles decimated (most of it is under the kit)


def log(*a):
    print('[soldier]', *a, flush=True)


def srgb(c):
    return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


# the palette: cell -> (base colour linear, roughness, metal, glow linear); 4 x 4 cells of 64 px
CELLS = ['suit', 'webbing', 'armor', 'plate', 'rubber', 'trim', 'visor', 'gunmetal', 'glove', 'joint', 'insignia', 'glass']


def palette(col):
    return {
        'suit': ((0.048, 0.067, 0.09), 0.95, 0.0, None),
        'webbing': ((0.119, 0.122, 0.125), 0.95, 0.0, None),
        'armor': (tuple(.032 + .50*c for c in col), .41, .26, tuple(.012*c for c in col)),
        'insignia': (tuple(.023 + .32*c for c in col), .43, .24, tuple(.008*c for c in col)),
        'glass': ((.102, .18, .22), .17, .48, None),
        'plate': ((0.24, 0.25, 0.27), 0.5, 0.55, None),
        'rubber': ((0.03, 0.03, 0.03), 0.8, 0.0, None),
        'trim': (col, 0.4, 0.0, tuple(c * 0.32 for c in col)),
        'visor': ((col[0] * 0.15, col[1] * 0.15, col[2] * 0.15), 0.15, 0.35, tuple(c * 0.48 for c in col)),
        'gunmetal': ((0.06, 0.06, 0.065), 0.4, 0.85, None),
        'glove': ((0.045, 0.04, 0.035), 0.75, 0.0, None),
        'joint': ((0.075, 0.08, 0.075), 0.9, 0.0, None),
    }


def cell_uv(name):
    i = CELLS.index(name)
    return ((i % 4) + 0.5) / 4.0, 1.0 - ((i // 4) + 0.5) / 4.0


# A padded square in each atlas cell. UVs stay inside the padding even on
# simple beveled panels. The cloth has a diagonal weave and a sewn border,
# enamel wears thin and exposes metal along the lip.
def finish(cell, team, base, rough, metal, glow, x, y):
    u = min(1, max(0, (x-8)/47))
    v = min(1, max(0, (y-8)/47))
    edge = min(u, 1-u, v, 1-v)
    mid = abs(u-.5)
    noise = (((x*15823 ^ y*7687) * 8677) % 997) / 997
    if cell in ('suit', 'joint', 'webbing', 'glove'):
        k = .75 + .34*noise + .24*((x+y) % 4 < 2)
        if cell == 'webbing':
            if .04 < edge < .08:
                k *= 1.8 if (x+y) % 5 < 3 else .45
            if .17 < v < .22:
                k *= .52
        base = tuple(c*k for c in base)
    if cell in ('armor', 'plate', 'insignia'):
        wear = edge < .016 + .034*noise and noise > .38
        k = (.76 + .15*noise + .35*(1-v)) * (.64 if .05 < edge < .09 else 1)
        base = tuple(c*k for c in base)
        rough += .22*(noise-.5)
        if wear:
            base, rough, metal = (.43, .46, .48), .45, .58
        if cell == 'insignia':
            # Split chevrons on blue, a broken diamond on orange.
            mark = mid < .36 and any(abs(v-t-mid*.65)<.052 for t in (.20,.43)) if team == 'a' else (
                .28 < mid+abs(v-.5) < .39 and mid > .03)
            if mark and noise > .04:
                base, rough, metal = (.87,.86,.76), .6, .11
    if cell == 'glass':
        # Sky reflection above the dark lower edge of the visor.
        k = .12 + .84*(1-v)**2
        base = tuple(c*k for c in base)
    return base, rough, metal, glow


def make_material(team, col):
    P = palette(col)
    N = 256
    imgs = {}
    for kind, cs in (('base', 'sRGB'), ('mr', 'Non-Color'), ('glow', 'sRGB')):
        im = bpy.data.images.new('soldier_%s_%s' % (team, kind), N, N, alpha=False)
        im.colorspace_settings.name = cs
        px = [0.0] * (N * N * 4)
        for i, nm in enumerate(CELLS):
            cx, cy = i % 4, i // 4
            for y in range(N // 4):
                row = N - 1 - (cy * (N // 4) + y)  # images are stored bottom row first
                for x in range(N // 4):
                    base, rough, metal, glow = finish(nm, team, *P[nm], x, y)
                    if kind == 'base':
                        c = [srgb(a) for a in base]
                    elif kind == 'mr':
                        c = [1.0, rough, metal]
                    else:
                        c = [srgb(a) for a in glow] if glow else [0.0, 0.0, 0.0]
                    k = (row * N + cx * (N // 4) + x) * 4
                    px[k:k + 4] = [c[0], c[1], c[2], 1.0]
        im.pixels = px
        im.pack()
        imgs[kind] = im
    m = bpy.data.materials.new('soldier_' + team)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def tex(im):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = im
        t.interpolation = 'Linear'
        return t
    tb, tm, tg = tex(imgs['base']), tex(imgs['mr']), tex(imgs['glow'])
    nt.links.new(tb.outputs['Color'], bsdf.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    nt.links.new(tg.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 3.0
    return m


def paint(ob, cell):
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    u, v = cell_uv(cell)
    # Project a single continuous panel per piece, without splitting any
    # vertices. The thinnest dimension is normally the depth of the panel.
    lo = [min(p.co[k] for p in me.vertices) for k in range(3)]
    spans = [max(p.co[k] for p in me.vertices)-lo[k] for k in range(3)]
    axes = sorted(sorted(range(3), key=lambda k: -spans[k])[:2])
    if ob.name.startswith(('helmet', 'glass', 'pack', 'crest')):
        axes = (0, 2)
    a, b = axes
    for loop in me.loops:
        pos = me.vertices[loop.vertex_index].co
        x = (pos[a]-lo[a])/max(spans[a], .0001)
        y = (pos[b]-lo[b])/max(spans[b], .0001)
        uv[loop.index].uv = (u + (x-.5)*47/256, v + (y-.5)*47/256)


def build(team, fbx, hold):
    reset()
    col = TEAMS[team]
    bpy.ops.import_scene.fbx(filepath=fbx)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    body = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    rig.animation_data_clear()
    rig.name = 'Rig'
    body.name = 'Soldier'
    mat = make_material(team, col)
    B = {b.name: b for b in rig.data.bones}
    J = lambda n: (rig.matrix_world @ B[n].head_local).copy()

    # the body: its own colours by the bone each vertex follows most (hands gloved, the joint rings as seams)
    gi = {g.index: g.name for g in body.vertex_groups}
    me = body.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    jm = [i for i, m in enumerate(me.materials) if m and 'Joint' in m.name]
    vcell = []
    for v in me.vertices:
        g = max(v.groups, key=lambda g: g.weight, default=None)
        n = gi.get(g.group, '') if g else ''
        vcell.append('glove' if (n.startswith('hand_') or n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')) else 'suit')
    uvd = me.uv_layers.active.data
    for p in me.polygons:
        for li in p.loop_indices:
            c = vcell[me.loops[li].vertex_index]
            if p.material_index in jm and c == 'suit':
                c = 'joint'
            uvd[li].uv = cell_uv(c)
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    dm = body.modifiers.new('dec', 'DECIMATE')
    dm.ratio = BODY_RATIO
    # (the armature modifier stays last: apply the decimation alone)
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
    body.select_set(False)

    parts = []

    def add(ob, bone, cell):
        paint(ob, cell)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        g = ob.vertex_groups.new(name=bone)
        apply_xform(ob)
        g.add([v.index for v in ob.data.vertices], 1.0, 'REPLACE')
        parts.append(ob)
        return ob

    def box(name, size, loc, bone, cell, bevel=0.015, segs=2, rot=(0, 0, 0)):
        return add(bevel_box(name, size, loc, bevel, 2 if bevel >= 0.03 else 1, None, rot), bone, cell)

    def ball(name, r, loc, scale, bone, cell, seg=16, rings=10):
        return add(sphere(name, r, loc, scale, None, seg, rings), bone, cell)

    def tube(name, r, depth, loc, bone, cell, rot=(0, 0, 0), verts=12, r2=None):
        return add(cyl(name, r, depth, loc, rot, verts, None, 0.0, r2), bone, cell)

    # Sections in millimetres, from bottom to top (arms run from shoulder to
    # wrist). Shift the centre with each section to follow muscle and bone.
    def shell(name, bone, cell, rings, side=0, count=12):
        verts, faces = [], []
        for j, (height, x, y, rx, ry) in enumerate(rings):
            for k in range(count):
                a = math.tau * k / count
                u, v = x + rx * math.cos(a), y + ry * math.sin(a)
                p = (side * height, v, -side * u) if side else (u, v, height)
                verts.append(tuple(c * .001 for c in p))
                if j:
                    b, c = (j-1)*count+k, (j-1)*count+(k+1)%count
                    faces.append((b, c, c+count, b+count))
        faces.extend([tuple(reversed(range(count))), tuple(range(len(verts)-count, len(verts)))])
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.update()
        ob = new_obj(name, me)
        smooth(ob, .76)
        return add(ob, bone, cell)

    def blend_edge(piece, other, influence):
        # Only the fabric bridges a joint. Its hard shell keeps its shape.
        primary = piece.vertex_groups[0]
        secondary = piece.vertex_groups.new(name=other)
        for v in piece.data.vertices:
            w = max(0, min(1, influence(v.co)))
            if w:
                primary.add([v.index], 1-w, 'REPLACE')
                secondary.add([v.index], w, 'REPLACE')

    # the body's landmarks (the rig at rest: a T-pose facing -Y, its left at +X)
    chest_f = -0.125   # the chest's front (y)
    # --- the hips: a belt of webbing with pouches, a groin plate
    box('belt', (0.30, 0.25, 0.05), (0, 0.0, 1.06), 'pelvis', 'webbing', 0.02, 2)
    box('buckle', (0.06, 0.02, 0.04), (0, -0.128, 1.06), 'pelvis', 'plate', 0.008, 1)
    box('groin', (0.13, 0.04, 0.12), (0, -0.118, 0.96), 'pelvis', 'armor', 0.02, 2, rot=(-0.12, 0, 0))
    for i, x in enumerate((-0.11, 0.11, -0.145, 0.145)):
        y = -0.12 if i < 2 else 0.06
        box('beltpouch%d' % i, (0.07, 0.05, 0.08), (x, y, 1.03), 'pelvis', 'webbing', 0.012, 2)
    shell('belt_back', 'pelvis', 'webbing', [
        (944,0,93,139,54), (989,0,100,161,59), (1056,0,99,147,48)])
    for sx in (-1, 1):
        box('belt_tab', (.046,.041,.079), (sx*.082,.144,1.012), 'pelvis', 'plate', .009)
    # --- the trunk: two stomach plates, a shaped chest plate and a back plate, a chest rig of pouches, a radio, straps
    box('abs1', (0.22, 0.04, 0.07), (0, -0.112, 1.13), 'spine_01', 'armor', 0.02, 2)
    box('abs2', (0.25, 0.04, 0.075), (0, -0.135, 1.215), 'spine_02', 'armor', 0.02, 2)
    # The ribs taper toward the belt. Blend the flexible liner across the
    # spine while keeping the outer breastplate rigid.
    liner = shell('liner', 'spine_02', 'suit', [
        (1060,0,5,137,111), (1140,0,0,141,116), (1260,0,0,165,136),
        (1370,0,0,202,151), (1450,0,12,213,149), (1510,0,9,150,114)])
    chest = liner.vertex_groups.new(name='spine_03')
    for v in liner.data.vertices:
        w = min(1, max(0, (v.co.z - 1.18) / .22))
        chest.add([v.index], w, 'REPLACE')
        liner.vertex_groups['spine_02'].add([v.index], 1-w, 'REPLACE')
    shell('chestplate', 'spine_03', 'armor', [
        (1280,0,-106,118,46), (1310,0,-105,154,69), (1415,0,-95,197,95),
        (1460,0,-92,193,91), (1510,0,-74,136,76)], count=16)
    for sign in (-1, 1):
        box('yoke', (.147,.024,.031), (sign*.084,-.165,1.465), 'spine_03', 'plate', .009, rot=(0,-sign*.31,sign*.39))
    box('backplate', (0.33, 0.05, 0.26), (0, 0.13, 1.38), 'spine_03', 'armor', 0.03, 3, rot=(0.08, 0, 0))
    box('chesttrim', (0.165, 0.016, 0.015), (0, -0.165, 1.481), 'spine_03', 'trim', 0.004, 1, rot=(-0.12, 0, 0))
    for i, x in enumerate((-0.085, 0.0, 0.085)):
        box('magpouch%d' % i, (0.07, 0.05, 0.10), (x, chest_f - 0.055, 1.27), 'spine_02', 'webbing', 0.012, 2)
        box('magflap%d' % i, (0.074, 0.054, 0.022), (x, chest_f - 0.057, 1.322), 'spine_02', 'webbing', 0.008, 1)
    box('radio', (0.055, 0.045, 0.09), (0.115, chest_f - 0.07, 1.43), 'spine_03', 'webbing', 0.012, 2)
    tube('radio_ant', 0.005, 0.13, (0.13, chest_f - 0.07, 1.53), 'spine_03', 'rubber', verts=6)
    for x in (-0.11, 0.11):
        box('strap%.2f' % x, (0.05, 0.27, 0.025), (x, 0.0, 1.535), 'spine_03', 'webbing', 0.008, 1)
    box('collar', (0.2, 0.17, 0.05), (0, 0.0, 1.535), 'spine_03', 'armor', 0.02, 2)
    # --- the pack: a bag with a lid, a rolled mat under it, an antenna
    shell('pack', 'spine_03', 'webbing', [
        (1204,0,198,84,45), (1238,0,205,129,68), (1360,0,207,143,79),
        (1472,0,200,131,77), (1512,0,192,107,61)])
    box('packlid', (.234,.118,.050), (0,.204,1.489), 'spine_03', 'armor', .021, rot=(.09,0,0))
    box('badge', (.154,.039,.158), (0,.274,1.366), 'spine_03', 'insignia', .014)
    for sx in (-1, 1):
        box('edging', (.031,.061,.23), (sx*.099,.247,1.366), 'spine_03', 'rubber', .012)
        box('signal', (.016,.012,.112), (sx*.099,.278,1.41), 'spine_03', 'trim', .004)
        box('clasp', (.04,.024,.037), (sx*.099,.277,1.297), 'spine_03', 'plate', .006)
        box('strap_end', (.032,.062,.099), (sx*.081,.248,1.215), 'spine_03', 'webbing', .008)
    tube('packroll', 0.042, 0.27, (0, 0.23, 1.19), 'spine_03', 'plate', rot=(0, math.pi / 2, 0))
    tube('antenna', 0.004, 0.32, (-0.09, 0.24, 1.65), 'spine_03', 'rubber', verts=6)
    # --- the head: a helmet with a brim, ear cups and a wrap visor; a face mask under it; a crest
    # Sloping brow, smoked wraparound glass and a narrow luminous line.
    shell('helmet', 'Head', 'armor', [
        (1630,0,37,86,87), (1690,0,12,119,124), (1744,0,4,123,139),
        (1795,0,16,105,117), (1832,0,20,70,81), (1840,0,21,46,56)], count=18)
    shell('brim', 'Head', 'plate', [(1734,0,-3,122,145),(1746,0,-4,126,147),(1757,0,1,120,135)], count=18)
    shell('glass', 'Head', 'glass', [(1654,0,-51,91,84),(1672,0,-48,113,103),
          (1712,0,-42,117,115),(1737,0,-39,114,110)], count=20)
    shell('visor', 'Head', 'visor', [(1704,0,-42,118,117),(1719,0,-42,118,117)], count=20)
    shell('chin', 'Head', 'armor', [(1582,0,-64,56,59),(1602,0,-72,75,68),
          (1645,0,-75,93,75),(1673,0,-74,98,65)])
    for sx in (-1, 1):
        tube('earcup', .047, .034, (sx*.109,.005,1.687), 'Head', 'plate', rot=(0,math.pi/2,0))
        tube('seal', .032, .014, (sx*.126,.005,1.687), 'Head', 'rubber', rot=(0,math.pi/2,0))
        box('cheek', (.036,.096,.041), (sx*.077,-.081,1.646), 'Head','plate',.009,rot=(.38,0,-sx*.52))
        tube('earhub', .019, .008, (sx*.134,.005,1.687), 'Head', 'trim', rot=(0,math.pi/2,0), verts=8)
    box('nape', (.128,.040,.061), (0,.121,1.699), 'Head', 'rubber', .014)
    for sx in (-1, 1):
        box('reflector', (.046,.008,.013), (sx*.03,.142,1.703), 'Head', 'trim', .003)
    for z in (1.615,1.631,1.647):
        box('vent', (.068,.012,.008), (0,-.144,z), 'Head', 'rubber', .003)
    if team == 'b':
        box('crest', (.045,.18,.029), (0,.016,1.838), 'Head','plate',.012)
    else:
        for sx in (-1, 1):
            box('ridge', (.021,.145,.025), (sx*.057,.012,1.826), 'Head','plate',.009,rot=(0,sx*.27,0))
    # --- shoulders and arms (along +-X at rest), hands gloved; thighs, knees, shins, boots
    for s, sg in (('l', 1), ('r', -1)):
        wr = J('hand_' + s)
        upper, lower = 'upperarm_'+s, 'lowerarm_'+s
        shell('sleeve', upper, 'suit', [
            (172,-sg*1441,65,76,81),(238,-sg*1440,65,91,89),
            (329,-sg*1434,57,77,80),(398,-sg*1440,66,68,66),(464,-sg*1441,70,52,56)], sg)
        shell('pauld', upper, 'armor', [
            (159,-sg*1460,65,73,84),(182,-sg*1467,65,95,102),
            (259,-sg*1460,65,102,112),(308,-sg*1449,63,85,96),
            (320,-sg*1448,63,81,90)], sg)
        shell('band', upper, 'trim', [(282,-sg*1456,65,97,108),(298,-sg*1452,64,92,104)], sg)
        # A raised ridge on the shoulder doubles as a second team cue.
        if team == 'b':
            shell('mantle', upper, 'plate', [(191,-sg*1482,65,91,103),
                  (206,-sg*1482,65,99,110),(240,-sg*1472,65,96,106)], sg)
        else:
            shell('piping', upper, 'plate', [(250,-sg*1463,65,104,115),(264,-sg*1460,65,104,114)], sg)
        elbow = shell('elbow', lower, 'joint', [(433,-sg*1441,74,53,56),(477,-sg*1441,74,62,65),
              (514,-sg*1441,67,58,60)], sg)
        blend_edge(elbow, upper, lambda p: (.501-abs(p.x))/.077)
        shell('bracer', lower, 'armor', [(503,-sg*1441,68,61,65),(535,-sg*1441,64,74,72),
              (580,-sg*1441,63,71,68),(684,-sg*1441,64,49,52),(693,-sg*1441,64,45,48)], sg)
        shell('wrist', lower, 'plate', [(662,-sg*1441,64,56,58),(682,-sg*1441,64,54,56)], sg)
        box('cuff_' + s, (0.04, 0.09, 0.08), (wr.x - sg * 0.005, wr.y + 0.003, wr.z - 0.01), 'hand_' + s, 'glove', 0.02, 2)
        th = J('thigh_' + s)
        an = J('foot_' + s)
        x = sg * 89
        leg = shell('trouser', 'thigh_'+s, 'suit', [
            (528,x,0,59,65),(597,x,-2,67,73),(722,x+sg*6,-5,84,99),
            (821,x+sg*5,3,89,113),(912,x,16,85,119),(978,x,23,77,95)])
        blend_edge(leg, 'pelvis', lambda p: (p.z-.86)/.182)
        shell('wrap', 'thigh_'+s, 'webbing', [(628,x,-4,76,85),(665,x,-4,80,92)])
        gaiter = shell('gaiter', 'calf_'+s, 'joint', [
            (127,x,34,53,61),(220,x,32,51,65),(354,x,27,73,86),
            (401,x,22,74,84),(482,x,6,61,70),(541,x,2,59,63)])
        blend_edge(gaiter, 'thigh_'+s, lambda p: (p.z-.467)/.15)
        box('thighplate_' + s, (0.052, 0.151, 0.2), (th.x + sg * 0.086, th.y - 0.005, 0.76), 'thigh_' + s, 'insignia', 0.018, 2)
        if s == 'r':
            box('holster', (0.06, 0.1, 0.15), (th.x - 0.09, th.y + 0.03, 0.66), 'thigh_' + s, 'webbing', 0.015, 2)
        shell('kneepad', 'calf_'+s, 'armor', [
            (448,x,-47,48,39),(507,x,-53,74,54),(555,x,-47,72,50),(588,x,-40,55,40)])
        shell('knee_rim', 'calf_'+s, 'plate', [
            (526,x,-55,74,55),(541,x,-53,75,55)], count=10)
        shell('greave', 'calf_'+s, 'armor', [
            (155,x,0,54,60),(192,x,1,62,65),(382,x,-6,78,78),(438,x,-7,77,70),(458,x,-4,66,60)])
        box('shin', (.045,.02,.188), (an.x,-.07,.315), 'calf_'+s, 'plate', .009, rot=(.095,0,0))
        # Taper the instep back toward the ankle. The toe cap travels with
        # the toe joint while the heel and tongue stay on the foot.
        shell('boot', 'foot_'+s, 'suit', [
            (16,x,-36,66,142),(55,x,-38,67,142),(86,x,-24,64,121),
            (120,x,9,61,87),(155,x,28,56,69)])
        shell('heel', 'foot_'+s, 'plate', [(28,x,65,56,42),(75,x,63,57,44),(92,x,58,51,39)])
        for h in (0, 1):
            box('lace', (.104,.032,.016), (an.x,-.111+h*.037,.095+h*.028),
                'foot_'+s, 'webbing', .006, rot=(.67,0,0))
        # The forefoot flexes at the ball. Tread sits on two separate
        # sections so the sole no longer passes through the toe on push-off.
        for fore, y, length in ((True,-.136,.109), (False,.012,.188)):
            joint = ('ball_' if fore else 'foot_') + s
            box('sole', (.132,length,.026), (an.x,y,.020), joint, 'rubber', .009, 1)
            for offset in (-.28, .28):
                box('tread', (.111,length*.36,.012), (an.x,y+offset*length,.006),
                    joint, 'joint', .004, 1)
        box('toecap_' + s, (0.124, 0.092, 0.069), (an.x, -0.151, 0.051), 'ball_' + s, 'plate', 0.02, 2)
        box('bootcuff_' + s, (0.11, 0.12, 0.06), (an.x, 0.02, 0.15), 'calf_' + s, 'webbing', 0.02, 2)

    # --- the rifle, in its own frame (x its right, y along the bore, z up; the butt's centre at the origin), placed on
    # the right hand where the hold puts it
    rparts = []
    def rbox(name, size, loc, cell, bevel=0.012, segs=2, rot=(0, 0, 0)):
        ob = bevel_box(name, size, loc, bevel, segs, None, rot)
        paint(ob, cell)
        rparts.append(ob)
    def rcyl(name, r, depth, loc, cell):
        ob = cyl(name, r, depth, loc, (math.pi / 2, 0, 0), 10, None)
        paint(ob, cell)
        rparts.append(ob)
    rbox('stock', (0.05, 0.19, 0.085), (0, 0.095, -0.02), 'plate', 0.015)
    rbox('buttpad', (0.052, 0.02, 0.1), (0, 0.006, -0.022), 'rubber', 0.008, 1)
    rbox('receiver', (0.06, 0.30, 0.095), (0, 0.33, -0.005), 'gunmetal')
    rbox('grip', (0.034, 0.05, 0.10), (0, 0.205, -0.085), 'rubber', 0.01, 1, rot=(0.3, 0, 0))
    rbox('mag', (0.038, 0.07, 0.14), (0, 0.28, -0.11), 'gunmetal', 0.01, 1, rot=(-0.25, 0, 0))
    rbox('handguard', (0.055, 0.25, 0.068), (0, 0.555, -0.005), 'plate', 0.015)
    rcyl('barrel', 0.015, 0.2, (0, 0.77, 0.0), 'gunmetal')
    rcyl('muzzlebrake', 0.023, 0.06, (0, 0.86, 0.0), 'gunmetal')
    rbox('sight', (0.032, 0.08, 0.04), (0, 0.33, 0.065), 'gunmetal', 0.008, 1)
    rbox('rifleglow', (0.061, 0.11, 0.012), (0, 0.52, 0.03), 'visor', 0.004, 1)
    for o in rparts:
        apply_xform(o)
    rifle = join(rparts, 'Rifle')
    RH = Matrix(hold['rf_in_hand'])
    M = B['hand_r'].matrix_local @ RH  # the rifle frame at rest: the hand's rest times the rifle in the hand
    rifle.data.transform(M)
    rifle.data.materials.clear()
    rifle.data.materials.append(mat)
    g = rifle.vertex_groups.new(name='hand_r')
    g.add([v.index for v in rifle.data.vertices], 1.0, 'REPLACE')
    parts.append(rifle)

    # no piece floats: each one's nearest vertex to the body (or to the piece it sits on: the pack's lid, roll and
    # antenna on the pack, the trims on their plates) within a centimetre (logged; the build stops otherwise)
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    trees = {o.name: BVHTree.FromObject(o, dg) for o in [body] + parts}
    on = {'packlid': 'pack', 'packroll': 'pack', 'antenna': 'pack', 'buckle': 'belt', 'chesttrim': 'chestplate',
          'radio_ant': 'radio', 'brim': 'helmet', 'crest': 'helmet', 'visor': 'helmet', 'neckguard': 'helmet', 'magflap0': 'magpouch0',
          'magflap1': 'magpouch1', 'magflap2': 'magpouch2', 'Rifle': None}
    worst = 0.0
    for o in parts:
        base = o.name.split('.')[0]
        key = next((k for k in on if base.startswith(k)), None)
        if key and on[key] is None:
            continue
        others = [trees[on[key]]] if key and on[key] in trees else [trees[body.name]] + [trees[q.name] for q in parts if q is not o and not q.name.startswith('Rifle')]
        # touching: an edge of the piece crosses the surface (it sits into it), else its nearest vertex's distance
        vs = o.data.vertices
        cross = any(t.ray_cast(vs[e.vertices[0]].co, vs[e.vertices[1]].co - vs[e.vertices[0]].co, (vs[e.vertices[1]].co - vs[e.vertices[0]].co).length)[0] is not None
                    for e in o.data.edges for t in others)
        gap = 0.0 if cross else min(min((t.find_nearest(v.co)[3] for t in others), default=1) for v in vs)
        worst = max(worst, gap)
        if gap > 0.01:
            log('FLOATS', o.name, '%.1f cm' % (gap * 100))
    log('pieces', len(parts), 'largest gap to what they sit on %.2f cm' % (worst * 100))
    assert worst <= 0.01, 'a piece of kit floats'

    # everything into the body: one mesh, one material
    for o in parts:
        o.data.materials.clear()
        o.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active

    # the rifle's two bones: its stock (along the bore) and its muzzle, under the right hand
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    hr = eb['hand_r']
    p0 = (M @ Vector((0, 0, 0, 1))).xyz
    pf = (M @ Vector((0, 0.1, 0, 1))).xyz
    pm = (M @ Vector((0, 0.89, 0, 1))).xyz
    b1 = eb.new('rifle')
    b1.head, b1.tail, b1.parent, b1.use_deform = p0, pf, hr, False
    b2 = eb.new('muzzle')
    b2.head, b2.tail, b2.parent, b2.use_deform = pm, pm + (pf - p0), hr, False
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)

    # the soldier's size: the rig and the mesh scaled together
    rig.scale = (SCALE, SCALE, SCALE)
    bpy.context.view_layer.update()
    for o in (rig, body):
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    me = body.data
    me.calc_loop_triangles()
    log(team, 'triangles', len(me.loop_triangles), 'vertices', len(me.vertices), 'bones', len(rig.data.bones),
        'top %.3f' % max((body.matrix_world @ v.co).z for v in me.vertices))
    return body, rig


def main():
    a = args()
    out, fbx, holdp = a[0], a[1], a[2]
    sheet = a[3] if len(a) > 3 else None
    hold = json.load(open(holdp))
    for team in TEAMS:
        body, rig = build(team, fbx, hold)
        bpy.context.scene.render.fps = 30
        if sheet:
            render_sheet(os.path.join(sheet, 'soldier_%s.png' % team), [body], [(0.5, 0.1), (math.pi / 2, 0.1), (math.pi, 0.1)], size=2.2, center=(0, 0, 0.95), color='TEXTURE')
        path = os.path.join(out, 'soldier_%s.glb' % team)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_texcoords=True, export_normals=True,
                                  export_materials='EXPORT', export_cameras=False, export_lights=False, export_skins=True,
                                  export_animations=False)
        log('wrote', path, os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    main()
