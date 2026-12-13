"""Bake Daniel Zhabotinsky's pickup into Arena's vehicle frame and surface atlas.

Run with Python 3, NumPy and Pillow. Pass the original GLB as the sole argument.
Source, creator, CC BY 4.0 and redistribution details are in ../CREDITS.
Download from https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-089/6c48c94be8974dc7a5932f697c0ba68f.glb
"""
import hashlib
import io
import json
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image
from vehicle_bodies import build as vehicle_bodies

data = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(data).hexdigest() != '5b1a31bb053d22f85cf39fb7fd22537204cb200d726d29c0be2e062a1299fb54':
    raise ValueError('Expected the documented Objaverse export')
size = struct.unpack_from('<I', data, 12)[0]
src = json.loads(data[20:20+size])
payload = memoryview(data)[28+size:]


def view(index):
    v = src['bufferViews'][index]
    start = v.get('byteOffset', 0)
    return payload[start:start+v['byteLength']]


def read(index):
    a = src['accessors'][index]
    width = dict(VEC2=2, VEC3=3, SCALAR=1)[a['type']]
    dtype = {5126: '<f', 5123: '<H', 5125: '<I'}[a['componentType']]
    return np.frombuffer(view(a['bufferView']), dtype, count=a['count'] * width,
                         offset=a.get('byteOffset', 0)).reshape(-1, width)


def image(index):
    item = src['images'][src['textures'][index]['source']]
    return np.asarray(Image.open(io.BytesIO(view(item['bufferView']))).convert('RGB'))


images = {k: image(k) for k in (0, 3, 6, 8, 11)}
parts = {}
# The original faces -X. Use a regular-cab F-150 4x4 with a 8 ft bed as a size reference.
# Axles sit at +/-1.7975 m. Keep the cabin rigid and add length ahead of the rear arch.
# https://www.fromtheroad.ford.com/content/dam/fordmediasite/us/en/library/2026/specs/2026_Ford_F150_Specs.pdf
scale = np.array([-2.94/118.62, .026, -.02931])
origin = np.array([2.1, -80.59, -.21])


def reshape_axis(pos, norm, axis, old, new):
    # Apply the inverse transpose of the local scale to panel normals.
    v = pos[:, axis]
    segment = np.searchsorted(old, v) - 1
    assert segment.min() >= 0 and segment.max() < len(old)-1
    norm[:, axis] /= (np.diff(new) / np.diff(old))[segment]
    v[:] = np.interp(v, old, new)


def bake(i, matrix):
    node = src['nodes'][i]
    if 'matrix' in node:
        matrix = matrix @ np.array(node['matrix']).reshape(4, 4).T
    for child in node.get('children', []):
        bake(child, matrix)
    # The front pair were posed steering. Use a straight rear wheel on
    # every hub. Drop the covered engine and its inner hood liner.
    if 'mesh' not in node or i in (45, 51, 54, 102, 105):
        return
    prim = src['meshes'][node['mesh']]['primitives'][0]
    attr = prim['attributes']
    mat = prim['material']
    pos = read(attr['POSITION']) @ matrix[:3, :3].T + matrix[:3, 3]
    norm = read(attr['NORMAL']) @ np.linalg.inv(matrix[:3, :3])
    if i == 48:
        pos -= (pos.max(0) + pos.min(0)) / 2
        dims = np.array([-.78, .78, -.294]) / np.ptp(pos, axis=0)
        pos *= dims
        norm /= dims
    else:
        pos = (pos - origin) * scale
        norm /= scale
        if i == 15:
            # Tuck the utility frame against the cab to clear the rear seat.
            pos[:, 0] = -.56 + (pos[:, 0]+.56)*.4
            pos[:, 1] = .95 + (pos[:, 1]-.95)*.8
            norm[:, 0] /= .4
            norm[:, 1] /= .8
        if i == 96:
            pos += np.array([.418, 1.275, -.405]) - (pos.min(0)+pos.max(0))/2
        else:
            # Move the axle arches as units. Extend the bed ahead of the
            # rear wheel and the nose beyond the front wheel.
            reshape_axis(pos, norm, 0,
                         [-3, -2.777, -1.94, -1, -.54, 0, .78, 1.04, 1.9, 2.31, 2.5],
                         [-3.02, -2.798, -2.0125, -1.0725, -.425, .035, .75, 1.1125,
                          1.9725, 2.527, 2.717])
            if i == 99:
                pos[:, 1] += .02  # Seat cushion follows the driver's hips.
            else:
                # Raise the shoulder line and deepen the box above the wheel tubs.
                reshape_axis(pos, norm, 1, [0, .82, 1.21, 1.919, 2.2],
                             [0, .85, 1.40, 1.953, 2.234])
                # Flatten the hood by lifting the leading edge. The bumper
                # stays low. Carry the slope into both components of the normal.
                x, y = pos[:, :2].T
                run = np.clip((x-.96)/1.44, 0, 1)
                rise = np.clip((y-.65)/.41, 0, 1)
                norm[:, 1] /= 1 + .246/.41*run*((y>.65) & (y<1.06))
                norm[:, 0] -= .246/1.44*rise*((x>.96) & (x<2.4))*norm[:, 1]
                y += .246*run*rise
    if i != 48:
        # Move the wheel openings intact and recover 20 mm at each bumper.
        reshape_axis(pos, norm, 0,
                     [-3.2,-2.15,-2.03,-1.04,-.49,1.99,2.34,3],
                     [-3.435,-2.385,-2.285,-1.295,-.235,2.245,2.575,3.235])
        # Compress the hood crown above the lamps, fading into the cowl.
        # Carry the same deformation across both sides of the hood seam.
        x, y = pos[:, :2].T
        blend = np.clip((x-1.18)/.52, 0, 1)
        crown = np.maximum(y-1.34, 0)
        norm[:, 1] /= 1 - .42*blend*(y>1.34)
        norm[:, 0] += .42/.52*crown*((x>1.18) & (x<1.70))*norm[:, 1]
        y -= .42*blend*crown
    norm /= np.maximum(np.linalg.norm(norm, axis=1, keepdims=True), 1e-8)
    x, y, z = pos.T
    idx = read(prim['indices']).reshape(-1, 3)
    # Sample the original trim textures at the vertices. Paint is tinted
    # per vehicle in C. The original artist's normals carry the panel curves.
    color = np.ones_like(pos)
    name = 'Trim'
    if mat == 0:
        name = 'Enamel'
    elif mat == 4:
        name = 'Windows'
        color[:] = [.139, .32, .418]
        color *= (.23+1.13*np.clip((y-1.40)/.43, 0, 1))[:, None]
    else:
        tex = images[src['materials'][mat]['pbrMetallicRoughness']['baseColorTexture']['index']]
        u, v = (read(attr['TEXCOORD_0']) % 1).T
        pixels = tex[(v*len(tex)).astype(int), (u*tex.shape[1]).astype(int)] / 255.
        color = .019 + .87*pixels**2.2
        if i in (15, 39):
            name = 'Utility'
        if mat == 3:
            color[:] = {21: [.83,.79,.68], 57: [1,.27,.021], 60: [.82,.87,.89],
                        84: [1,.24,.02], 87: [.82,.016,.008]}[i]
        if i in (57, 60):
            color[:] = [.043, .057, .074]
        if mat == 6:
            color[:] = np.where((norm[:, 0:1]**2 > .8), [.58,.55,.43], [.06,.055,.045])
        if mat == 5:
            # Pick out the pressed steel dish and centre cap. Preserve
            # the darker inset around the lug holes and the rubber shoulder.
            radius = np.hypot(x,y)
            color[radius<.218] = [.033,.038,.043]
            color[(radius<.218) & (z>-.082)] = [.036,.038,.042]
            color[(radius<.218) & (z<-.105)] = [.066,.073,.08]
            color[radius<.05] = [.365,.37,.35]
            name = 'Wheel'
    # Split the steering wheel and seat pair out for the open buggy.
    if i in (96, 99):
        name = "Cockpit"
    # Split the faces at atlas boundaries, never across the middle of
    # a triangle. Duplicate vertices only where the UV mapping changes.
    finish = np.full(len(idx), 'trim', dtype='U8')
    tri = pos[idx].mean(axis=1)
    if mat == 0:
        finish[:] = 'coat'
        finish[(np.abs(tri[:, 2])>.72) & (tri[:, 1]<1.37)] = 'spray'
    if mat == 5:
        r = np.hypot(x, y)
        finish[r[idx].mean(1)<.222] = 'hub'
        finish[r[idx].mean(1)>.359] = 'tread'
    if mat == 3:
        finish[:] = 'coat'
    for kind in np.unique(finish):
        selected = idx[finish == kind]
        ids, inverse = np.unique(selected.ravel(), return_inverse=True)
        c = color[ids].copy()
        if kind == 'spray':
            uv = np.column_stack((.5+x/6.2, .04+.2*(y-.28)))
            c *= (.99-.32*np.clip(.96-y[ids], 0, 1))[:, None]
        elif kind == 'hub':
            uv = np.column_stack((.15+.45*x, .52+.45*y))
        elif kind == 'tread':
            uv = np.column_stack((np.arctan2(y, x)/(2*np.pi)+.5, .92+z*.39))
            # Unroll each triangle across the seam before deduplicating.
            angles = uv[selected, 0]
            seam = (np.ptp(angles, axis=1)>.5)[:, None] & (angles<.5)
            ids, inverse = np.unique((selected+len(pos)*seam).ravel(), return_inverse=True)
            uv = np.vstack((uv, uv+[1,0]))[ids]
            ids %= len(pos)
            c = np.full((len(ids),3), [.065,.061,.055])
        else:
            band, step = (.52,.15) if kind == 'coat' else (.78,.035)
            uv = np.column_stack((.66+.111*(x+z*.14), band+step*(.62*z+.68*(y-.85))))
        if kind != 'tread':
            uv = uv[ids]
        parts.setdefault(name, []).append((pos[ids], norm[ids], uv, c, inverse))


def wheel_spokes():
    # Machined split spokes use the shared wheel mesh and the hub atlas band.
    verts, indices = [], []
    for angle in np.arange(6)*np.pi/3:
        for sign in (-1,1):
            for r, a, w, z in [(.045, .03, .224, -.125), (.113, .09, .106, -.139),
                               (.195, .215, .073, -.123)]:
                for offset in (-1,1):
                    theta = angle+sign*a+offset*w
                    verts.append([r*np.cos(theta), r*np.sin(theta), z])
            i = len(verts)-6
            for j in (i, i+2):
                indices.extend([j,j+1,j+2,j+1,j+3,j+2])
    p = np.array(verts)
    parts['Wheel'].append((p, np.tile([0,0,-1],(len(p),1)), [.15,.52]+.45*p[:,:2],
                           np.tile([.42,.45,.46], (len(p),1)), np.array(indices)))


def fender_lips():
    # Sweep a rolled lip along each opening. The front terminates on the
    # bumper and tapers inward where the nose wraps around the lamps.
    rear = [(-.50,.52),(-.46,.66),(-.40,.77),(-.32,.88),(-.22,.94),
            (-.11,.97),(0,.98),(.11,.97),(.22,.94),(.32,.88),(.40,.77),
            (.46,.64),(.50,.46)]
    front = [(-.46,.47),(-.43,.62),(-.36,.76),(-.26,.88),(-.15,.95),
             (-.06,.99),(.04,1),(.15,.98),(.25,.93),(.36,.84),(.44,.77)]
    for axle, path in [(-1.7975,rear),(1.7975,front)]:
        xy = np.array(path)
        direction = np.gradient(xy, axis=0)[:, ::-1] * [-1,1]
        direction /= np.linalg.norm(direction, axis=1, keepdims=True)
        xy[:, 0] += axle
        width = 1.045 - .15*np.maximum(.88-xy[:,1],0) - .20*np.maximum(xy[:,0]-1.81,0)
        for side in (-1,1):
            section = [(-.015,-.124),(-.015,-.012),(-.004,0),(.045,0),(.058,-.016),(.065,-.13)]
            rings = [np.column_stack((xy+offset*direction, side*(width+depth)))
                     for offset,depth in section]
            # Seal both ends where the cut edge is visible from below.
            for end in (0,-1):
                cap = np.array([ring[end] for ring in rings])
                if (side < 0) != (end == -1):
                    cap = cap[::-1]
                normal = np.cross(cap[1]-cap[0],cap[-1]-cap[0])
                normal /= np.linalg.norm(normal)
                parts['Trim'].append((cap,np.tile(normal,(6,1)),np.tile([.5,.78],(6,1)),
                                      np.tile([.025,.029,.032],(6,1)),
                                      np.array([0,1,2,0,2,3,0,3,4,0,4,5])))
            for a,b in zip(rings,rings[1:]):
                normal = -side*np.cross(b-a,np.gradient((a+b)/2,axis=0))
                normal /= np.linalg.norm(normal, axis=1, keepdims=True)
                p = np.vstack((a,b))
                n = len(a)
                triangles = np.arange(n-1)[:, None]+[0,n,1,1,n,n+1]
                if side > 0:
                    triangles = triangles[:, ::-1]
                uv = np.column_stack((.5+.14*p[:,0], .76+.035*p[:,1]))
                parts['Trim'].append((p,np.vstack((normal,normal)),uv,
                                      np.tile([.038,.044,.052],(len(p),1)),triangles.ravel()))


def trim_panels():
    # Chamfered mouldings, built once into the existing trim batch. Each
    # local frame has an outward normal and two axes in the face plane.
    def panel(center, face, width, height, depth, cut, color, group='Trim'):
        n = np.array(face)
        v = np.array([0, 1, 0] if not n[1] else [0, 0, 1])
        u = np.cross(v, n)
        w, h = width/2, height/2
        bevel = min(.012, cut*.65)

        def ring(inset, offset):
            a, b, c = w-inset, h-inset, cut-inset*.5
            corners = ((-a+c,-b),(a-c,-b),(a,-b+c),(a,b-c),
                       (a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c))
            ring = np.array([center + x*u + y*v + offset*n for x,y in corners])
            if n[0] == 1 and center[0] > 2 and center[1] > .8:
                # Sweep the lamps back around the fender corners.
                ring[:, 0] -= .014 + .365*np.maximum(abs(ring[:, 2])-.536, 0)
            if n[2] and center[0] < -2.7:
                # Turn the side lens inward to meet the tailgate lamp.
                ring[:, 2] -= n[2]*.66*np.maximum(-ring[:, 0]-2.869, 0)
            return ring
        front = ring(bevel, 0)
        base = ring(0, -depth)
        shoulder = ring(0, -bevel)
        vertices, normals, triangles = [], [], []

        def polygon(points):
            normal = np.cross(points[1]-points[0], points[-1]-points[0])
            normal /= np.linalg.norm(normal)
            start = len(vertices)
            vertices.extend(points)
            normals.extend([normal]*len(points))
            for i in range(1, len(points)-1):
                triangles.extend((start, start+i, start+i+1))

        polygon(front)
        for a,b in ((base, shoulder), (shoulder, front)):
            for j in range(8):
                polygon([a[j-1], a[j], b[j], b[j-1]])
        p = np.array(vertices)
        if group == 'Enamel':
            uv = np.column_stack((.5+p[:,0]/6.2, .04+.2*(p[:,1]-.28)))
        else:
            uv = np.column_stack((.5+.14*(p@u), .78+.025*(p@v)))
        parts[group].append((p, normals, uv, np.tile(color, (len(p),1)), np.array(triangles)))

    black, steel = [.018,.022,.028], [.18,.216,.235]
    chrome, ice = [.49,.54,.56], [.86,.97,1]
    front, rear, top = (1,0,0), (-1,0,0), (0,1,0)
    # Move end caps with the bumpers and steps with the cabin.
    nose, tail, cab = .235, -.235, .255
    panel((nose+2.442,1.074,0), front, 1.805,.448,.151,.074,black)
    panel((nose+2.454,1.075,0), front, 1.084,.426,.038,.054,steel)
    panel((nose+2.462,1.075,0), front, 1.041,.388,.025,.043,black)
    for row in range(4):
        panel((nose+2.476,.955+row*.08,0), front, 1.02,.021,.021,.007,steel)
    panel((nose+2.492,1.073,0), front, .213,.098,.042,.037,chrome)
    panel((nose+2.496,1.073,0), front, .179,.069,.016,.026,black)
    panel((nose+2.50,.776,0), front, 1.77,.088,.178,.037,steel)
    panel((tail-2.774,1.167,0), rear, 1.408,.158,.103,.045,black)
    panel((tail-2.784,1.17,0), rear, .284,.072,.034,.021,steel)
    panel((tail-2.792,.539,0), rear, 1.84,.134,.213,.042,black)
    # High stop lamp and two clear cargo lenses above the back glass.
    panel((-.166,1.825,0), rear, .456,.081,.105,.028,black)
    panel((-.177,1.826,0), rear, .268,.052,.024,.013,[.42,.008,.012])
    for sign in (-1,1):
        panel((-.176,1.826,.176*sign), rear, .056,.043,.021,.012,chrome)
        # Seat posts land on the existing split cushions. Keep the front
        # padding behind the driver's helmet throughout the steering pose.
        seat = sign*.405
        for post in (-.073,.073):
            panel((.045,1.503,seat+post), front, .018,.123,.018,.006,chrome)
        panel((.077,1.622,seat), front, .286,.193,.118,.049,[.078,.092,.107])
        panel((.086,1.625,seat), front, .252,.151,.027,.038,[.144,.156,.167])
    # Recess the display inside a satin surround on the dashboard.
    panel((.719,1.32,0), rear, .344,.208,.083,.026,steel)
    panel((.711,1.32,0), rear, .326,.193,.022,.022,black)
    panel((.706,1.324,0), rear, .293,.158,.016,.012,[.038,.14,.21])
    for row,w in enumerate((.121,.084,.107)):
        panel((.701,1.36-row*.034,.116-w/2), rear, w,.009,.01,.004,[.32,.77,.88])
    # Driver-side filler door with a recessed perimeter and painted face.
    panel((-.84,1.045,-.961), (0,0,-1), .224,.209,.056,.039,black)
    panel((-.84,1.045,-.965), (0,0,-1), .211,.196,.017,.033,[1,1,1], 'Enamel')

    for sign in (-1,1):
        side = (0,0,sign)
        # Return the vertical lenses around the bed corners.
        panel((-2.835,1.011,.960*sign), side, .290,.484,.108,.038,black)
        panel((-2.838,1.012,.972*sign), side, .259,.446,.033,.032,[.46,.009,.012])
        for y in (.863,1.161):
            panel((-2.816,y,.981*sign), side, .143,.055,.023,.016,[1,.032,.013])
        panel((-2.829,.989,.982*sign), side, .112,.042,.019,.009,ice)
        # Door pulls, mirror housing with inset glass, and side repeater.
        panel((.213,1.221,.999*sign), side, .247,.095,.044,.034,black)
        panel((.218,1.232,1.016*sign), side, .194,.031,.029,.012,steel)
        panel((.76,1.513,1.101*sign), rear, .256,.167,.128,.041,black)
        panel((.754,1.516,1.105*sign), rear, .22,.135,.021,.031,[.29,.42,.52])
        panel((.894,1.496,1.133*sign), front, .164,.021,.019,.009,[1,.43,.032])
        panel((1.179,1.238,.991*sign), side, .204,.074,.034,.014,black)
        panel((1.179,1.25,1.002*sign), side, .158,.018,.017,.007,chrome)
        panel((nose+2.453,1.076,.711*sign), front, .324,.351,.094,.046,[.047,.066,.088])
        for y in (.989,1.155):
            panel((nose+2.468,y,.697*sign), front, .184,.084,.034,.027,steel)
            panel((nose+2.478,y,.697*sign), front, .129,.047,.026,.014,ice)
        for y in (.921,1.228):
            panel((nose+2.476,y,.706*sign), front, .289,.028,.025,.011,ice)
        panel((nose+2.477,1.074,.842*sign), front, .029,.302,.027,.011,ice)
        panel((nose+2.472,1.075,.732*sign), front, .239,.027,.025,.009,[1,.361,.029])
        panel((cab+.19,.433,.992*sign), top, 1.74,.281,.072,.055,black)
        for x in (-.294,.704):
            panel((cab+x,.484,.949*sign), top, .098,.214,.108,.023,black)
        panel((cab+.19,.397,1.135*sign), side, 1.64,.026,.034,.011,steel)
        panel((-1.55,1.414,.90*sign), top, 2.646,.113,.049,.03,black)
        panel((tail-2.736,.991,.829*sign), rear, .159,.518,.108,.044,[.14,.008,.012])
        for z in (.782,.876):
            panel((tail-2.746,1.008,z*sign), rear, .026,.418,.025,.01,[1,.028,.016])
        panel((tail-2.747,.921,.829*sign), rear, .108,.048,.02,.012,ice)


for root in src['scenes'][0]['nodes']:
    bake(root, np.eye(4))
trim_panels()
fender_lips()
wheel_spokes()
vehicle_bodies(parts)
# Check the standard body without the utility variant's extra front guard.
body = np.vstack([chunk[0] for group in ('Enamel', 'Trim') for chunk in parts[group]])
paint = np.vstack([chunk[0] for chunk in parts['Enamel']])
np.testing.assert_allclose([np.ptp(body[:, 0]), body[:, 1].max(), np.ptp(paint[:, 2])],
                           [5.795, 1.953, 2.030], atol=.005)

# Match the short chassis and wide track used by the buggy in vehicles.inc.
buggy = np.vstack([chunk[0] for group in ("Buggy", "BuggyPaint") for chunk in parts[group]])
np.testing.assert_allclose(np.ptp(buggy, axis=0)[[0,2]], [4.786, 2.070], atol=.005)

doc = dict(asset=dict(version='2.0', extras=src['asset']['extras']), scene=0,
           scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[])
doc['asset']['extras']['changes'] = 'Arena adaptation. Reframed, regrouped, recolored and retextured. See CREDITS.'
blob = bytearray()


def store(array, typ):
    while len(blob) % 4:
        blob.append(0)
    index = len(doc['accessors'])
    raw = array.astype('<H' if typ == 'SCALAR' else '<f').tobytes()
    doc['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=len(raw),
                                    target=34963 if typ == 'SCALAR' else 34962))
    blob.extend(raw)
    doc['accessors'].append(dict(bufferView=index, componentType=5123 if typ=='SCALAR' else 5126,
                                 count=len(array), type=typ, min=np.atleast_1d(array.min(0)).tolist(),
                                 max=np.atleast_1d(array.max(0)).tolist()))
    return index


for name, chunks in parts.items():
    offset = np.cumsum([0]+[len(c[0]) for c in chunks])
    assert offset[-1] < 65536
    for positions, normals, uv, colors, triangles in chunks:
        assert len(positions) == len(normals) == len(uv) == len(colors)
        assert all(np.isfinite(a).all() for a in (positions, normals, uv, colors))
        assert triangles.min() >= 0 and triangles.max() < len(positions)
    attrs = {key: store(np.vstack([c[k] for c in chunks]), 'VEC2' if k==2 else 'VEC3')
             for k, key in enumerate(('POSITION','NORMAL','TEXCOORD_0','COLOR_0'))}
    indices = np.concatenate([c[4]+offset[k] for k,c in enumerate(chunks)])
    print(name, offset[-1], len(indices)//3)
    doc['scenes'][0]['nodes'].append(len(doc['nodes']))
    doc['nodes'].append(dict(name=name, mesh=len(doc['meshes'])))
    doc['meshes'].append(dict(name=name, primitives=[dict(attributes=attrs, indices=store(indices,'SCALAR'))]))
doc['buffers'] = [dict(byteLength=len(blob))]
header = json.dumps(doc, separators=(',',':')).encode()
header += b' ' * (-len(header)%4)
blob.extend(bytes(-len(blob)%4))
out = Path(__file__).resolve().parents[1] / 'models' / 'pickup.glb'
out.write_bytes(struct.pack('<4sIII4s', b'glTF',2,28+len(header)+len(blob),len(header),b'JSON')+
                header+struct.pack('<I4s',len(blob),b'BIN')+blob)
