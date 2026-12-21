# Jetski on PSP

The title, countdown, race, pause and results are states in `main.c`. Each
vblank advances one tick and reads the PSP pad. All arithmetic in the game
is integer. The standalone Allegrex target has no C library dependency.

## Track coordinates

Run `node courses.mjs` here after rebuilding the cart's course headers. The
converter stores the same 256 points and tangent directions per track,
distances along the course and required buoy sides. It narrows lateral
offsets for the shorter steering range. No generated terrain textures,
models or game data files need to accompany the ELF.

The path wraps, race distance does not. A signed lateral coordinate
measures rightward displacement in centimetres. A tangent of (1024, 0)
points along positive world X. The camera follows the tangent. Momentum
and curvature move the rider across it. Throttle, braking and boost set
forward speed. The rider can steer less aggressively while airborne.
Buoy crossings test the segment swept during a tick. Reserve builds on
clean gates and jumps. AI opponents run independent pace and lane cycles.

## Presentation

`ge.h` contains the PSP graphics command list setup and bitmap type,
adapted from romdev's racing example. `water.h` samples the same swell as
the physics on a perspective grid and submits one triangle strip per
row pair. Shading combines slope, reflections and projected ripples.
The banks use track-section seeds. `riders.h` projects the course objects
and draws layered silhouettes from far to near. `display.h` draws the
480 by 272 overlay. The framebuffer stride is 512 pixels.

`tests/jetski-psp.mjs` in the repository root uses romdev to play the ELF
in PPSSPP. Capture the menu, steering and an entire lap after changing
the simulation. A fixed-address ELF running in PPSSPP does not establish
retail firmware compatibility or frame rate on a physical PSP.
