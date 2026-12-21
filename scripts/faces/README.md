# Rebuilding the faces

Fighter and Street Toughs share 32 synthetic identities. The checked-in
`heads.bin` contains only neutral facial depth sampled from
[Google GNM Head v4.0](https://huggingface.co/google/gnm-v4).
The games load ordinary GLBs. The model weights, Python and depth table
stay out of the carts.

Run the following commands at the repository root to regenerate the cast.
Node reads the checked-in table directly.

```sh
node games/fighter/tools/make-textures.mjs
node games/fighter/tools/make-characters.mjs
node games/fighter/tools/make-characters.mjs crowd
node games/brawler/tools/make-textures.mjs
node games/brawler/tools/make-characters.mjs
node tests/face-relief.mjs
node tests/fighter-sockets.mjs
node tests/fighter-beard.mjs
node tests/brawler-heads.mjs
node games/brawler/tools/check-skin.mjs
```

## Rebuild the table

Only changes to identities or sampling require this step. The script
downloads checksum-pinned Google model data and the 68 landmark definitions
into the supplied cache directory. Allow about 55 MB for the downloads.
The original bake used NumPy 2.3.5 and SciPy 1.18.1.

```sh
OPENBLAS_NUM_THREADS=1 python3 scripts/faces/bake.py ~/.cache/cartwheel-gnm
```

The character name seeds the identity coefficients. Each record starts with
a 16-byte space-padded name followed by 161 rows of 131 little-endian
signed 16-bit depths. One unit is 0.01 mm. The eye line and mouth height
align each model with its game's rig. The fit fades out at the skull edge,
inner lips and eye pivots. The `softMouth` option preserves the upper lip
contour and spreads the transition over the cheeks. Existing UVs, hair, jaw, eyelids, expression
targets and animation controllers remain in use. Each game includes
the [Apache 2.0 notice](../../games/fighter/assets/GNM-LICENSE.txt).

## Inspect the result

Build `fighter_test`, `brawler` and `brawler_auto`. On a graphics test
host with romdev, run `node tests/face-review.mjs current`. Compare the
GL and WebGPU frames under `out/face-review/current` at full resolution.
Inspect the portraits for exposed eyeballs, eyelid gaps, floating eyebrows,
and teeth showing through the lips. Check the same characters in combat.
`tests/fighter-portraits.mjs` measures the eye directions through the
selection and result poses. `tests/brawler-guards.mjs` checks the live
expressions in Street Toughs.
