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
# The original faces -X. Use the single-cab Hilux as a size reference.
# Bumpers span 5.325 m, wheelbase 3.085 m and roof height 1.795 m.
scale = np.array([-2.94/118.62, .026, -.0275])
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
            pos += np.array([.418, 1.155, -.38]) - (pos.min(0)+pos.max(0))/2
        else:
            # Move the axle arches as units. Extend the bed ahead of the
            # rear wheel and the nose beyond the front wheel.
            reshape_axis(pos, norm, 0,
                         [-3, -2.777, -1.94, -1, -.54, 0, .78, 1.04, 1.9, 2.31, 2.5],
                         [-3.02, -2.798, -2.0125, -1.0725, -.425, .035, .75, 1.1125,
                          1.9725, 2.527, 2.717])
            if i == 99:
                pos[:, 1] -= .1  # Seat cushion follows the driver's hips.
            else:
                # Add depth to the bedsides and lower the roof above the beltline.
                reshape_axis(pos, norm, 1, [0, .82, 1.21, 1.919, 2.2],
                             [0, .82, 1.265, 1.795, 2.076])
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
        color *= (.23+1.13*np.clip((y-1.27)/.43, 0, 1))[:, None]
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
        if mat == 6:
            color[:] = np.where((norm[:, 0:1]**2 > .8), [.58,.55,.43], [.06,.055,.045])
        if mat == 5:
            # Pick out the pressed steel dish and centre cap. Preserve
            # the darker inset around the lug holes and the rubber shoulder.
            radius = np.hypot(x,y)
            color[radius<.218] = [.16,.17,.18]
            color[(radius<.218) & (z>-.082)] = [.036,.038,.042]
            color[(radius<.218) & (z<-.105)] = [.32,.33,.32]
            color[radius<.05] = [.365,.37,.35]
            name = 'Wheel'
    # Split the faces at atlas boundaries, never across the middle of
    # a triangle. Duplicate vertices only where the UV mapping changes.
    finish = np.full(len(idx), 'trim', dtype='U8')
    tri = pos[idx].mean(axis=1)
    if mat == 0:
        finish[:] = 'coat'
        finish[(np.abs(tri[:, 2])>.72) & (tri[:, 1]<1.24)] = 'spray'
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
            uv = np.column_stack((.5+x/6, .04+.2*(y-.28)))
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


for root in src['scenes'][0]['nodes']:
    bake(root, np.eye(4))
# Check the standard body without the utility variant's extra front guard.
body = np.vstack([chunk[0] for group in ('Enamel', 'Trim') for chunk in parts[group]])
np.testing.assert_allclose([np.ptp(body[:, 0]), body[:, 1].max()], [5.325, 1.795], atol=.005)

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
