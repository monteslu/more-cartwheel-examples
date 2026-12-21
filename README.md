# more-cartwheel-examples

[![CI](https://github.com/monteslu/more-cartwheel-examples/actions/workflows/ci.yml/badge.svg)](https://github.com/monteslu/more-cartwheel-examples/actions/workflows/ci.yml)

Eleven more games built with
[cartwheel-engine](https://github.com/monteslu/cartwheel-engine), a 2D and 3D
game engine in C, after the ones in
[cartwheel-examples](https://github.com/monteslu/cartwheel-examples). Each
game is written to push the engine: to find what it lacks (split screen for
four, crowds of thousands, skinned fighters, ragdolls, a party game's many
small scenes, a dungeon of 120 generated floors) so the generic fixes go back
into the engine. Seven of the games are for one to four players on one
machine, one pad each; the fighter is for two, and Sky Fighter, Tux Racer and
(for now) Jetski are for one player.

The games ship as [wasmcart](https://github.com/wasmcart/wasmcart) carts
(`.wasc`): one file per game that runs in a browser, in Node, in a native
player and in RetroArch, with GL and WebGPU in the same cart.

In most of the games everything is made by code in this repository (models,
textures, levels, sound and music) except a few fonts, which ship with their
licence (SIL Open Font License). Arena uses a CC BY 4.0 pickup and CC0 animation sources. Sky Fighter also builds on CC0 and
public-domain sources (Poly Haven surface scans, an F-15 model, open
elevation data, a U.S. Air Force engine recording), and Tux Racer is a
reimplementation of the GPL original with its data, so that one game is
GPL-2.0-or-later. Each game's `CREDITS` file says what is what.

## The games

### arenafps

![Arena FPS squad advancing on Crossroads below the Farmlands windmill](docs/screenshots/arenafps.jpg)

This first-person shooter supports solo play with bots and split screen for
up to four players. Bots use jump pads and drop from rooftops. Skyvault opens
on two observatories overlooking a gorge. Take the high causeway or use the
lower routes for cover. Pick a two-seat truck in Farmlands, Courtyard or Foundry,
or head to Terraces for a rooftop fight at dusk. Choose deathmatch, team
deathmatch, co-op waves or Battle, where two armies fight over command posts.
Move with the left stick and look with the right. See the [Arena guide](games/arenafps/README.md)
for the full controls and mode rules.

### Street Toughs (brawler)

![Street Toughs players Rook, Mika and Jet fighting outside Neon Arcade](docs/screenshots/brawler.jpg)

Street Toughs, a side-scrolling street brawler for one to four players on one shared
screen. Four stages (an alley, the docks, an arcade and a roof), a crowd that
surrounds you, crates and barrels with food and weapons, and a three-phase
boss at the end of each stage. Knocked-down bodies fall loose as ragdolls.
Attack with the west face button, kick with the north, jump with the south,
grab with the right shoulder,
spin with the left. `games/brawler/` (its [README](games/brawler/README.md)
has the full controls).

### coopplatformer

![coopplatformer: four players leap across a meadow gap toward an arc of coins](docs/screenshots/coopplatformer.jpg)

A co-op side-scrolling platformer for one to four players on one shared
screen. The camera pulls back to keep everyone in view, and anyone left behind
is carried to the group in a bubble. Four regions left to right (a meadow,
torchlit caves, a flooded ruin and a volcano with a boss), three abilities
that open the way (an air jump, wall claws and a dash), secrets and a map
screen. Jump with the south face button, run with the west, dash with the
right shoulder, the map on Back.
`games/coopplatformer/` (its [README](games/coopplatformer/README.md) has the
full controls).

### crawler

![A swarm closes in at a foundry junction on floor 41 of Crawler](docs/screenshots/crawler.jpg)

A co-op maze dungeon crawler for one to four players on one shared top-down screen: 120 floors in six tilesets, each a
maze of corridors and rooms with spawners pouring monsters out, locked doors and the keys that open them, food,
potions, treasure and a stair down. Health drains all the time and food gives it back. Four heroes (the Brute, the
Warden, the Mage and the Ranger), sixteen charms, elixirs that last the run, and spawners that never stop pouring:
up to 120 monsters on a screen. Hold the shoot button to stand and shoot, walk into a monster to fight it, magic uses a potion on
everything on the screen. `games/crawler/` (its [README](games/crawler/README.md) has the full controls and how the
floors are made).

### fighter

![Fighter match on the harbour rooftop as Mara lands a flying kick on Grit](docs/screenshots/fighter.jpg)

A one-on-one fighting game: 2D rules, 3D look. Two players, or one against
the computer. Five fighters, three stages, special moves on stick motions,
parries, throws, and a training mode that shows hitboxes and frame data.
Punch with the west face button, kick with the south, block with the east; the
stick picks a high, mid or
low attack. `games/fighter/` (its [README](games/fighter/README.md) has the
full controls and the move notation).

### hordeshooter

![Two players defend the Yard against the fourth wave as a crowd closes in from the right](docs/screenshots/hordeshooter.jpg)

One to four players hold a walled yard against a horde that never stops
coming, on one shared camera that zooms out to keep everyone in view. Gems
level you up into upgrades, power-ups lie around the yard (shotgun, rail
gun, flamer, buzzsaws, shields...), a boss comes every fifth wave, and the
yard is held after the boss of wave 20. Move with the left stick, aim and
fire with the right, throw a blast with the left shoulder.
`games/hordeshooter/` (its [README](games/hordeshooter/README.md) has the full
controls and the power-up list).

### jetski

The [PSP homebrew edition](https://github.com/monteslu/cartwheel-psp-demos) brings the five circuits to PPSSPP with a dedicated 480×272 renderer.

![Jetski approaching a ramp between sunlit sandstone walls in Red Reach](docs/screenshots/jetski.jpg)

Nudge the stick left or right after takeoff to adjust your landing. Come down level and feel the hull bounce as it meets the water.

Watch the riders lean into a turn and brace against the waves. The number on each vest matches the stand-up hull.

Try the [stand-up race craft](games/jetski/README.md#the-craft) for tight turns, submarines and pole stands. Your choice applies to the entire field.

Ride the swell out of Crater Atoll’s lagoon in Jetski. Cycle between the chase camera, the rider’s view and a wider view with the left shoulder. The same waves lift the craft and wash over the hull on every graphics preset. Six riders race three laps through five places: a volcanic atoll at sunset, a
granite fjord whose falling tide opens a shortcut, a river in a red canyon whose current carries you, a port at night with a tanker under way, and an open-sea
squall whose swell keeps building. Swells throw you into the air and big
steel ramps throw you further, long enough for a flip or a kick, with a few bigger ones for more air still. Come down nose first and you dive under and come back up. Every buoy you pass on the correct side raises your top speed: each stands tall over the water with an arrow pointing the way past, and an arrow on screen always shows where the next one is. The whole field rides one kind of craft, picked on the menu: a sit-down runabout, stable and fast on the straights, or a stand-up, ridden on your feet behind a hinged handlepole, slower but quick and tight in the turns, easy to fall off, with tricks of its own (a submarine, a pole stand, a flat spin, a superman).
Every course runs calm, choppy or in a storm: the weather sets the waves and the wind, a calm shows rocks a rough sea covers, and each course has one way that only some seas open. Once a race a set of big waves rolls through the pack. Race a championship alone or with a second player in split screen. The forecast lets you choose which course to race each day. You can also try a time trial, chain tricks in stunt mode or explore in free roam. [See the cameras, waterfront and controls](games/jetski/README.md).

### partypack

![partypack: four rafts paddle for buoys in Raft Rush](docs/screenshots/partypack.jpg)

A party game for one to four players on one shared screen; CPU players fill
the empty seats. A board tournament of four, six or eight rounds over eleven
mini-games (2D, 2D physics, 3D racing and 3D water: Hurdle Dash, Echo, Stack
Attack, Blast Ring, Beat Box, Loop Racers, Quick Quiz, Raft Rush, Sumo Push,
Coin Rush, Tile Drop), free play and a trophy room. Each mini-game's card
names the buttons it uses. `games/partypack/` (its
[README](games/partypack/README.md) has more).

### skyfighter

![skyfighter: the F-15 banks among the balloons of Country Fair](docs/screenshots/skyfighter.jpg)

Sky Fighter, an arcade jet combat game for one player. Eight missions, each
over its own terrain with its own targets: hot-air balloons over farmland,
prop fighters and dirigibles in an alpine valley, fuel depots in a desert
canyon, interceptors over an island, a mothership over a city, a snowbound
fortress, the North Pole, and oil rigs at dusk. Guns, guided missiles,
flares, an afterburner and an airbrake; a crash breaks the jet into Box3D
pieces. Bank and pitch with the left stick, guns on the right trigger,
missiles with the west face button, afterburner with the east, flares with the
left trigger.
`games/skyfighter/` (its [README](games/skyfighter/README.md) has the mission
table and the full controls).

### tuxracer

![tuxracer: Tux sliding down Bunny Hill toward the start gate](docs/screenshots/tuxracer.jpg)

Tux Racer, a work-in-progress reimplementation of the classic
[Tux Racer](https://tuxracer.sourceforge.net/) 0.61 (Jasmin Patry and
Sunspire Studios, 1999 to 2001, GPL) on cartwheel-engine. Tux belly-slides
down the original courses, with the original penguin, music and sounds
converted from the GPL data, the sliding rebuilt on Box3D, and the look on
the engine's PBR terrain, sky, cascaded shadows, particles and post effects.
Practice on any of the 13 courses in sunny, cloudy or night conditions, or
race the Canadian Cup. Steer with the stick, paddle with the south face button,
brake with the east,
jump with the west. One player. GPL-2.0-or-later, see its LICENSE and CREDITS.
`games/tuxracer/` (its [README](games/tuxracer/README.md) has the controls
and the credits).

### Pirates

![Pirates: four captains set sail around a volcanic archipelago](docs/screenshots/pirates.jpg)

A shared-screen naval game for one to four players: cooperative voyages,
competitive treasure races, ship upgrades, a volcanic archipelago and a
calmer palm lagoon. It builds with the pinned engine SDK; no local
engine patches are needed. CI includes Pirates with the other games; tagged
releases publish `pirates.wasc` with the others.
[Its README](games/pirates/README.md) covers controls, builds, credits and
romdev verification.

## Play

Tagged versions are on the
[Releases](https://github.com/monteslu/more-cartwheel-examples/releases)
page: one cart per game, `<game>.wasc` (`arenafps.wasc`, `brawler.wasc`,
`coopplatformer.wasc`, `crawler.wasc`, `fighter.wasc`, `hordeshooter.wasc`,
`jetski.wasc`, `partypack.wasc`, `pirates.wasc`, `skyfighter.wasc`, `tuxracer.wasc`). Each cart holds GL and WebGPU: a host that has WebGPU
runs it on WebGPU, any other on GL. Every push to `main` also builds them:
the repository's
[Actions](https://github.com/monteslu/more-cartwheel-examples/actions) tab,
the latest green run, then **Artifacts** (`release-carts`).

Hosts that run the carts:

| Host | How |
|---|---|
| [wasmcart](https://github.com/wasmcart/wasmcart), the web and Node player | `npx wasmcart partypack.wasc`, or open the cart in its web player |
| [wasmcart-native](https://github.com/wasmcart/wasmcart-native), a native player | `wasmcart-run partypack.wasc` |
| [wasmcart-libretro](https://github.com/wasmcart/wasmcart-libretro), a libretro core | load the cart in RetroArch (it runs a cart's GL path) |

Plug in one pad per player; player 1 can also use the keyboard.

## Build

The games build against cartwheel-engine's prebuilt SDKs: the engine,
three.c, Box2D, Box3D and the rest come compiled (one SDK per target,
attached to the engine's release; see the engine's
[docs/sdk.md](https://github.com/monteslu/cartwheel-engine/blob/main/docs/sdk.md)),
so a build compiles only the games. You need cmake, ninja, a C17 compiler,
Node.js, git and curl; on Linux also the EGL and GLESv2 runtime (Mesa). On
Ubuntu:

```sh
sudo apt-get install cmake ninja-build clang nodejs npm curl libegl1 libgles2
```

Then:

```sh
scripts/fetch-deps.sh   # the cart SDK and this machine's SDK, pinned with sha256 in scripts/deps.lock
scripts/build.sh        # build/cart-wgpu (the carts) and build/native (the same games as native programs, for the tests)
```

| Tree | What | Where |
|---|---|---|
| `build/cart-wgpu` | the dual GL + WebGPU carts, the ones that ship | `build/cart-wgpu/carts/<app>.wasc` |
| `build/native` | native executables, this machine's compiler: what the gates compare the carts with | `build/native/games/<game>/<app>` |

`TARGETS=cart-wgpu` (or `native`) builds one tree. Carts link as dev carts
by default (no ThinLTO, no wasm-opt: seconds instead of a minute, the same
simulation); `RELEASE=1` links them as releases ship. Any arguments go to
ninja: `scripts/build.sh -j4 fighter` builds only fighter in each tree.

### Building native yourself

Releases ship the carts only, but every game also builds as a native
program for Linux x64 and arm64, Windows x64, macOS arm64 and Android arm64.
Fetch the target's SDK and toolchain, build its tree, and package it with the
engine's cwexport and the game's `project.cwproj` presets:

```sh
CW_SDK_TARGETS=linux-x64 CW_TOOLCHAINS=1 scripts/fetch-deps.sh
TARGETS=linux-x64 scripts/build.sh
node deps/cartwheel-sdk/linux-x64/tools/cwexport.mjs --project games/fighter --preset linux-x64 --build build/linux-x64
```

The trees are `linux-x64`, `linux-arm64`, `windows-x64` (cross-compiled on
Linux), `android-arm64` and `macos-arm64` (on a Mac); the preset has the
same name. A native build renders with WebGPU (Dawn) and falls back to OpenGL
ES 3.0; `CW_GPU=gl` or `CW_GPU=webgpu` picks one.

To build the engine from source instead (to work on it, or on a machine no
SDK runs on), fetch with `CARTWHEEL_ENGINE_SOURCE=1 scripts/fetch-deps.sh`
(the engine at the pinned commit and its own dependencies) or
`CARTWHEEL_ENGINE=../cartwheel-engine scripts/fetch-deps.sh` (a checkout);
`scripts/build.sh` then builds the engine with the games, as the engine's
project.

## Run

Natively:

```sh
build/native/games/arenafps/arenafps
```

The carts with any wasmcart host:

```sh
npx wasmcart build/cart-wgpu/carts/arenafps.wasc
```

Each game also builds a `<game>_auto` app that plays by itself (bots or CPUs
in every seat), for the tests and screenshots.

## Tests

The gates are in `tests/gates.json` (arenafps, hordeshooter) and
`tests/<game>-gates.json` (the others). A gate runs an app on every host it
names with the same frame count and input script, and compares each run with
the native one: the frames within a pixel bound, and the game's named debug
state (scores, positions, hashes of the simulation) exactly. Each gate also
runs a control (one frame short, or a different input) that must fail, so a
gate that cannot tell runs apart fails too. Gates with a `webgpu` entry run
again on WebGPU and are compared with the GL run.

```sh
node tests/gate.mjs --hosts native                                   # tests/gates.json, native, GL
node tests/gate.mjs --gates-file fighter-gates.json --gpu webgpu     # fighter's gates on WebGPU, every host they name
```

`tests/gate.mjs` runs cartwheel-engine's gate runner with `CW_PROJECT_ROOT`
set to this repository. The engine's
[testing guide](https://github.com/monteslu/cartwheel-engine/blob/main/docs/guides/testing.md)
covers the hosts (native, Chromium, wasmcart-native, romdev), the test GPU
settings it expects in `~/.config/cartwheel/`, and the gate format. Without
GPU hardware, `CW_TEST_GPU=software` runs on Mesa's software renderers
(llvmpipe for GL, lavapipe for WebGPU), as CI does.

`tests/cart-smoke.mjs` plays each `_auto` cart for a few frames in wasmcart's
Node host (what CI runs). `tests/native-replay.mjs` runs each game's replay
gate (a self-playing `<game>_auto` session) on a native build without the
gate runner, and `tests/compare-replays.mjs` compares two such runs (GL and
WebGPU, say) field for field.
The newcomer and idle-seat gates (`tests/<game>-newcomer.mjs`, `tests/<game>-idle-seat.mjs`,
`tests/crawler-left-behind.mjs`, `tests/crawler-find-the-way.mjs`) play a
game's built cart through romdev on GL and WebGPU the way a first-time player
would: only by what the screen shows, and beside a second pad that joined and
then sits idle. AGENTS.md describes what every game needs from them.
The grounding gates (`tests/arenafps-grounding.mjs`, `tests/skyfighter-grounding.mjs`)
run a native build on software GL and check that every placed prop stands on
the ground or on something that carries it; each has a control that puts the
old floating placement back and must fail.
`tests/arenafps-split-bench.mjs` measures what each extra split-screen view
costs, and `scripts/partypack-suite.sh` runs partypack's checks in pieces.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to
`main`, on pull requests and by hand (workflow_dispatch), against the pinned
cart SDK. It builds the eleven carts and the self-playing `<game>_auto` carts
of the nine games that have one, and runs `tests/cart-smoke.mjs`: each game's
`_auto` cart (or its own cart where it has none) plays at least 60 frames in
wasmcart's Node host on Mesa's software Vulkan (lavapipe, the WebGPU path),
must exit cleanly and leave a picture that is not blank. With `--warmup`, Arena FPS,
Fighter and Jetski start with 120 frames so shader loading can finish.
A loading screen gets one retry at 300 frames. The gates, which
compare the carts with native runs on every host, run locally on a GPU
(`tests/gate.mjs`).

Pushes to `main` link the carts as releases ship. Pushing a `v*` tag builds
the eleven `<game>.wasc` again at the tag, checks that every one's manifest
carries the tag's version (`tests/cart-version.mjs`), and publishes them as a
GitHub release, its notes taken from [CHANGELOG.md](CHANGELOG.md). The tagged
commit must have a green run on `main`: push to `main`, wait for the run to
go green, then `git tag v0.3.0 && git push origin v0.3.0`.

Every cart's manifest says which version it is, and the build works it out
from the checkout (the engine's `cw_add_app`): a build of a `v*` tag is that
version (`0.27.3`), any other build the last tag plus the commit
(`0.27.3-dev.g1a2b3c4`), so a cart built locally or from `main` is never taken
for a release.

## Layout

| Path | Contents |
|---|---|
| `games/<game>/` | one game: its C sources, `CMakeLists.txt`, `CREDITS`, `README.md`, `project.cwproj` (native export presets, the description and author), `art/` (its launcher art: `art.json`, icon, cover, background, logo, title and screenshots), its assets and `tools/` |
| `games/<game>/tools/` | the scripts that generate the game's assets (models, textures, levels, colour grades, sound), committed next to their output |
| `games/<game>/programs/` | the game's three.c program table: `<game>.txt` and the C generated from it |
| `tests/` | the gates, their input scripts, the gate and replay runners, the cart smoke test, benchmarks |
| `scripts/deps.lock` | the pinned cartwheel-engine commit and its SDKs (sha256) |
| `scripts/fetch-deps.sh`, `scripts/build.sh` | fetch the SDKs (or the engine) and build |
| `CMakeLists.txt` | the top of the build against an SDK (`find_package(cartwheel)`), adding each game; with the engine from source, the engine's project |
| `deps/`, `build/`, `out/` | fetched dependencies, build trees, test output (all gitignored) |

## Working on the games

- Each game is a cartwheel app: `cw_main` returns a `cw_app_desc` with a
  fixed-tick update and a render callback. The engine's headers
  (`deps/cartwheel-sdk/<host>/include/cartwheel/*.h`) are its API reference.
- The simulation is deterministic on every host: fixed ticks, randomness from
  `cw_rng`, trig from `cartwheel/math.h`, no fast-math. State a gate checks
  is published by name with `cw_debug_*`.
- Generated assets come from the game's `tools/` scripts: change the script,
  rerun it and commit both.
- When a game draws a new material state, the gates fail and name it. Add it
  to the game's program table with the engine's tool,
  `node deps/cartwheel-sdk/<host>/tools/programs.mjs <app> --build build/native`,
  and commit the generated files.
- To work on the engine and the games together, link an engine checkout:
  `CARTWHEEL_ENGINE=../cartwheel-engine scripts/fetch-deps.sh`. Engine
  changes go into cartwheel-engine first; then pin its new release in
  `scripts/deps.lock`.
- A change is done when its gates pass natively on GL and WebGPU.

## Character faces

Fighter and Street Toughs use [32 individual face shapes](scripts/faces/README.md)
fitted to their animated characters. See them up close on the selection
screens. The facial geometry is baked into the models before packing.

![Tempo and Mara on the Fighter selection screen](games/fighter/art/shot-4.jpg)

![Mika on the Street Toughs selection screen](games/brawler/art/shot-5.jpg)

## License

The face generator incorporates modified data from [Google GNM Head](https://github.com/google/GNM)
under [Apache 2.0](games/fighter/assets/GNM-LICENSE.txt).

The game code is MIT, see [LICENSE](LICENSE), except `games/tuxracer`, which is
GPL-2.0-or-later (its [LICENSE](games/tuxracer/LICENSE) and
[CREDITS](games/tuxracer/CREDITS): the original Tux Racer's courses, model,
music and sounds are GPL v2). The fonts keep their own licence (SIL Open Font
License 1.1), shipped beside each font. Arena’s [pickup model](games/arenafps/models/pickup.glb)
is adapted from Daniel Zhabotinsky’s Conquer ’89 Pickup under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [Arena credits](games/arenafps/CREDITS).
