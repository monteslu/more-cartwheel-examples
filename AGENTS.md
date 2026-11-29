# Working in more-cartwheel-examples

Games built with [cartwheel-engine](https://github.com/monteslu/cartwheel-engine),
one directory each under `games/`. They build against the prebuilt engine SDKs
pinned in `scripts/deps.lock` and ship as dual GL + WebGPU carts (`.wasc`).

## Build and test

| Command | Does |
|---|---|
| `scripts/fetch-deps.sh` | fetches the pinned SDKs and the engine source at the same commit (its test tools) into `deps/` |
| `scripts/build.sh [app ...]` | builds `build/native` (this machine) and `build/cart-wgpu` (the cart that ships); `TARGETS=native` for one tree |
| `node tests/gate.mjs --gates-file <game>-gates.json [gate ...]` | runs a game's gates: the same run on every host it names, frames and debug state compared, each with a control run that must fail |
| `node tests/cart-smoke.mjs <game>` | a short headless run of each game's cart (what CI runs) |
| `node deps/cartwheel-engine/tools/check-prompts.mjs games/<game>` | the prompt check below (CI runs it for every game listed in `PROMPT_GAMES`) |

Gates and screenshots that use the GPU go through the engine's GPU lock:
`node deps/cartwheel-engine/tools/with-gpu-suite.mjs <name> <command>`.
`scripts/partypack-suite.sh` shows how a game's whole suite is split into short
lock holds.

## No strobing

Nothing in any game may strobe. Every flash swells and fades: a light, a hit glow or a full-screen tint rises over a
few frames and fades over many, anything that can retrigger (a weapon's muzzle light, a hit flash, a damage tint) is
held up by a burst instead of restarting, and any blink is a soft pulse at 2 Hz or slower. The engine's accessibility
guide (`docs/guides/l10n-a11y.md`, "Flashes") has the thresholds and the recipes.

`tests/flash-sweep.mjs` holds it: each entry of `tests/flash-sweep.json` runs a stretch of a game's brightest play
through romdev on GL and on WebGPU (the gate it names gives the app, input, start requests and environment) and checks
every frame with the engine's `tools/flash-check.mjs --host romdev` (WCAG 2.3.1 / Harding flash and red-flash limits,
and no regular flicker above 3 Hz): one romdev `frame({op:'flash'})` call a run, never a request per frame;
`--host native` runs the native build instead. Each entry's control, the same frames with an 8 Hz full-screen strobe
over them, must fail; a `mustFail` entry is a game's own control (the old behaviour a fix replaced), whose run must
still fail. A new game adds entries for
its explosions, hits, weapons, pickups, weather, menus and transitions, and for its normal play end to end: a whole
race or round on several of its courses or levels, and its title screen's moving scene. A short stretch misses what
only comes round now and then (a chase camera beside a ramp, a pack's wake, an attract shot past a buoy).

Ordinary motion strobes too. Spray and particles shown or hidden by a per-tick condition flicker (turning a
GPUParticles3D's `emitting` on restarts its emission window and kills the particles in the air): leave it on and ease
the tint's alpha instead. A camera at arm's length from repeated structure (piles, stiffeners, deck paint) or riding
the chop sweeps it through the picture several times a second: keep it clear and smooth its height. Saturated red
(linear R over 80 % of R+G+B) counts as red flashes wherever it is broken up by water or passed close by. A hashed
"random" pattern stepped by the tick can be periodic: use a real hash.

## Newcomer and idle-seat gates

Bots and soaks know the map and always press something, so they cannot catch a
game that only someone who already knows it can finish, or one that a second
pad put down on the table holds hostage. Every game gets two gates of its own,
both on the built cart through romdev, on GL and on WebGPU:

- **Newcomer gate.** From power-on to the end of the first level, race, round
  or match, driven only by what the screen shows: the title's prompts, the
  objective text, markers and arrows (read from the debug fields the game
  draws them from), never a route or map the test knows in advance. Its
  control turns the cue off (a `sw` debug switch) and must leave the player
  short of the goal in the same frames.
- **Idle-seat gate.** A second pad joins, then never touches anything. The
  first player must still reach play and finish the first level, race or round:
  no ready check, select screen or instructions card that waits for ever, no
  shared camera or tether that holds the player back, no lives or quota spent or
  raised for the seat nobody plays. Its control (a `sw` switch that brings the
  old wait or tether back) must fail.

Pause, resume, retry and quit belong in one of the two. The existing ones show
the shape: `tests/crawler-find-the-way.mjs`, `tests/arenafps-newcomer.mjs`,
`tests/brawler-newcomer.mjs` and `tests/hordeshooter-newcomer.mjs` (newcomer:
the player acts on what the screen showed 0.3 s before and aims and judges
distance with a wandering error, as a person does; a bot that aims perfectly
proves nothing about difficulty), and
`tests/crawler-left-behind.mjs`, `tests/coopplatformer-idle-seat.mjs`,
`tests/fighter-idle-seat.mjs`, `tests/partypack-idle-seat.mjs`,
`tests/pirates-idle-seat.mjs` and `tests/arenafps-idle-seat.mjs` (idle seat).
Look at the frames they save: a frame hash cannot show that the way is
readable. A new game is not done until both gates pass.

The repository pins one engine release. When you move the pin, change the engine
commit and every SDK line (with its sha256) in `scripts/deps.lock`, run
`scripts/fetch-deps.sh`, and re-run every gate of every game you touch: a new
engine can change what a frame looks like. A release that changes a shader
extension restamps every program table, and configure stops on a stale one:
regenerate them with the SDK's own tool (the one that matches the SDK you build
with), a few tables at a time (several at once on a fresh SDK race unpacking
three.js), and commit the `_gl.c` and `_wgpu.c` it writes, the level viewers'
tables (`games/*/tools/levelview/programs`) included:
`node deps/cartwheel-sdk/linux-x64/tools/programs.mjs --table games/<game>/programs/<game>.txt [--table ...]`.

## Showing controls

Prompts use the engine's button prompts (`cartwheel/prompt.h`): text names the
action, and the engine draws the glyph for the device each player holds. A pad
gets a diamond of four dots with the button to press solid, a keyboard a keycap,
a touch screen the on-screen control.

- Never write a button's name or colour in text or art: `{jump}: hop a gap`, not
  a letter or "the green button". Different pads put different letters and
  colours on the same button, and a keyboard or phone has none. The word "Start"
  is the one exception.
- Text says what the button does; the glyph says which one. Draw text that holds
  prompts with `cw_prompt_text` (markup: `{action}`, `{left|right}` for a pair,
  `{pad:west}` for one physical input), and single glyphs with
  `cw_prompt_action` or `cw_prompt_binding`.
- Colours belong to the game. A green lane is fine; telling the player to press
  green is not.
- When a design is about position (lanes, answer slots), lay it out where the
  buttons sit: west, south, east left to right, or a diamond.
- Confirm is south and back is east on every pad.
- Do not track the last device yourself: ask `cw_prompt_device_of`.
- Pass the seat to a prompt that one player reads (a split-screen HUD, a ready
  slot) and `-1` to one every seat reads (a title, an instructions card).
- Every pad has four face buttons, a d-pad, two shoulders, Start and Back.
  Sticks and analog triggers are not always there: anything a game needs must
  also have a binding on a button or the d-pad.

`check-prompts.mjs` fails on the usual slips in string literals ("A: jump",
"(B)", "press X", "LB / RB", "RT: gas"). It cannot see letters drawn in art or in
code, so review those by hand, and move keyboard hints such as "W / S: gas" to
the markup too. A line that really means it carries `prompt-ok: <reason>` on it
or on the line above.
