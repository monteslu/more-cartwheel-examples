# Jet Ski and Pirates river showcases

Use a source checkout with the river API. The pinned SDK still builds the
original games and cannot run these checks. With the engine dependencies
installed, from the games repository on Linux run

```sh
export CW_ENGINE="$(realpath ../cartwheel-engine)"
cmake -G Ninja -S "$CW_ENGINE" -B build/native -DCW_ENGINE_ONLY=ON \
  -DCW_PROJECT_DIR="$PWD" -DCW_WGPU=ON -DCW_RIVER_SHOWCASE=ON
cmake -G Ninja -S "$CW_ENGINE" -B build/cart-wgpu -DCW_ENGINE_ONLY=ON \
  -DCW_PROJECT_DIR="$PWD" -DCW_WGPU=ON -DCW_RIVER_SHOWCASE=ON \
  -DCMAKE_TOOLCHAIN_FILE="$CW_ENGINE/cmake/cart.cmake"
for target in native cart-wgpu; do
  cmake --build build/$target --target jetski pirates jetski_auto pirates_auto
done
node tests/river.mjs
```

The showcase option enables the river in the playable games. It defaults off.
The autopilots always wait for configuration. Set CW_RIVER to a mean speed
in m/s for a native run, or post the debug command `river 1.2 10 3` to
Jet Ski or `river 0.65 7 3` to Pirates. Arguments are mean speed, wind speed
and erosion clock multiplier. The command rebuilds the bed. Zero speed
preserves the same wind and shoreline for the control. Depth comes from
the race terrain or the island distance field, capped at five metres. These
are existing maps with a prescribed current along +Z.

The CPU check runs both configurations twice at a fixed 60 Hz, with offline
audio and CW_RIVER_GRID enabled. It checks active flow, discharge error,
sediment, replay and craft movement. The sampled position is the craft at
the start of a game tick. Open `out/river/inspector.html` for the last
snapshot. Each sample stores depth, X and Z velocity, bed change and total
suspended solid thickness in SI units.

For the remote GPU pool, set CW_GPU_RUNNER to the remote-gpu-suite.mjs
path when the runner is outside the adjacent internal-cartwheel checkout.
Run

```sh
CW_GPU_LANE=steammachine-7600,bazzite-7600,bazzite-780m node tests/river-capture.mjs
```

This stages only the test tools, runtimes, gate definitions and built
autopilots. Native and Chromium carts run GL and WebGPU with the same
frame-3 commands. The comparison checks the selected debug fields exactly
and embeds the native GL frames in the inspector. To compare saved captures
against a fresh CPU replay run `node tests/river.mjs --compare`.
