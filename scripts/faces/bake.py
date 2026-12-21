"""Bake neutral GNM Head surfaces for the existing game rigs. Offline only."""
import hashlib
from pathlib import Path
import sys
from urllib.request import urlopen

import numpy as np
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).parent
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)


def source(name, url, digest):
    path = CACHE / name
    if not path.exists():
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f'Checksum mismatch: {path}')
    return path


model = np.load(source('head.npz',
    'https://huggingface.co/google/gnm-v4/resolve/e79c193317f634d9d608118cd15035fe7ed69a03/v4_0/gnm_head.npz',
    '89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44'))
marks = np.loadtxt(source('marks',
    'https://raw.githubusercontent.com/google/GNM/90ba15b0d4ab97c32414a363463f66e8e9215b18/gnm/shape/data/landmarks/head_sparse_68.txt',
    'd8b6066a87ca37c48bcf4d0834542db841709b65cb983e873fa1e441a22219d0'))
skin = model['vertex_groups'][list(model['vertex_group_names']).index('skin_exterior')] > .5
mean = model['template_vertex_positions']
basis = model['vertex_identity_basis'].astype(float).reshape(len(model['identity_names']), -1)
# Millimetres from the eye line. One texel per mm, signed depth in 10 micrometre units.
y, x = np.mgrid[-110:51, -65:66]


def relief(name):
    seed = int.from_bytes(hashlib.sha256(name.encode()).digest()[:8], 'little')
    identity = np.random.default_rng(seed).normal(0, .72, len(basis)).clip(-1.8, 1.8)
    vertices = mean + (identity @ basis).reshape(mean.shape)
    lm = (vertices[marks[:, ::2].astype(int)] * marks[:, 1::2, None]).sum(axis=1)
    left, right = lm[[36, 39]].mean(axis=0), lm[[42, 45]].mean(axis=0)
    eyes = (left + right) / 2
    # Match the game eye spacing and mouth height. Anchor depth at the nose root.
    u = (vertices[:, 0] - eyes[0]) * 64 / (right[0] - left[0])
    v = (vertices[:, 1] - eyes[1]) * 70 / (eyes[1] - lm[[62, 66], 1].mean())
    z = (vertices[:, 2] - lm[27, 2]) * 1000
    visible = skin & (z > -45) & (abs(u) < 82) & (v < 75) & (v > -122)
    xy = np.column_stack((u[visible], v[visible]))
    depth = LinearNDInterpolator(xy, z[visible])(x, y)
    missing = np.isnan(depth)
    depth[missing] = NearestNDInterpolator(xy, z[visible])(x[missing], y[missing])
    return np.rint(gaussian_filter(depth, 1.65) * 100).astype('<i2')


# Stable ordering independent of the generator's CLI filters.
names = """bolt grit vex mara tempo rook dolly mika jet thug punk runner knifer
bruiser thrower guard heckler creep foreman matron ringmaster colossus arthur crowd0 crowd1 crowd2 crowd3 crowd4 crowd5 crowd6 crowd7 crowd8""".split()
with (ROOT / 'heads.bin').open('wb') as out:
    for name in names:
        out.write(name.encode().ljust(16))
        out.write(relief(name).tobytes())
