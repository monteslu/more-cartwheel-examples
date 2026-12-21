# Fighter

A one-on-one fighting game: 2D rules, 3D look. Two players on one screen, or one player against the computer.
Five fighters, three stages, a training mode that shows hitboxes and frame data.

All five fighters and the nine spectators have individual facial shapes.
The [shared face generator](../../scripts/faces/README.md) fits Google GNM
Head geometry to each rig offline. The cart contains the finished models
and the [Apache 2.0 notice](assets/GNM-LICENSE.txt).

![Tempo and Mara on the Fighter selection screen](art/shot-4.jpg)

## Playing

Run `fighter` (or `scripts/build.sh` then `build/native/.../fighter`). Pick Play, join with a pad (the south face button; the host maps the keyboard to pad 0), choose a fighter (left / right) and a stage (up / down), lock in with kick (the south face button).

When both players pick the same fighter, the second seat gets an alternate outfit in selection and during the match. Its life bar, shots and super lighting follow the new colors even if the fighters cross sides. The last Arcade opponent uses the same alternate outfit.

Two seats and one of them never locks in (a second pad that joined and was put down): once the other player has locked in,
the select screen waits 12 seconds, counting the last 6 down ("P2 has not locked in: the computer plays P2 in 5"), then
the computer plays that seat with the fighter it shows. Any press on that seat's pad starts the wait again; back on the
select screen every seat is its player's again. `sw seat_wait 1` (every cart) waits for ever instead, the control of
`tests/fighter-idle-seat.mjs`.

The camera never shakes: hits, throws, wall splats, knockdowns, supers and the KO are felt in each player's own pad (rumble; the computer's fighter has none).

Three buttons: punch, kick and block. The stick (or d-pad) picks where a punch or kick goes.

| Action | Pad |
|---|---|
| Walk (hold), dash (tap twice) | left stick or d-pad, left / right |
| Jump (up-forward, up-back: that way) | up |
| Crouch (hold) | down |
| Punch | west face button |
| Kick | south face button |
| Block | east face button or right shoulder |
| Throw (punch + kick together) | north face button or left shoulder, or punch + kick |

The game reads pads only and names no keys: every wasmcart host maps the keyboard to pad 0 with its own keymap. The
screens show each control with the engine's pad button prompts.

Attack height: up with a button for a high attack (press them together), nothing for a mid one, down for a low one, forward for a
stepping one (it moves in). Every fighter has its own eight: for example Bolt has a straight (punch), a rising elbow
(up + punch), a low jab (down + punch), a lunge punch (forward + punch), a side kick (kick), a roundhouse (up + kick),
a sweep (down + kick) and a step kick (forward + kick).

Blocking is a button, not holding back:
- Block alone guards high and mid attacks. Down + block is a low guard: it stops low and mid attacks, and high
  attacks pass over it (a crouch).
- So: a high is blocked standing (or ducked), a low must be blocked low, a mid is blocked either way.
- A low attack crouches the attacker too, so a high attack whiffs over it.
- Blocking costs nothing except chip damage from specials (an eighth of the damage, never a knockout). Blocked hits fill a
  guard gauge under the life bar; when it fills, the guard breaks and you are open for a moment. It drains when you
  stop blocking.
- A parry: press block (fresh, not held) in the last few frames before a hit lands, at the right height, and you are
  free at once while the attacker is still recovering. Pressing block again within half a second of the last press
  opens no parry window, so mashing does not work.
- Throws beat blocking; press punch + kick as you are grabbed to break the throw.

Moving, jumping and crouching:
- Hold forward or back to walk, diagonals included. A walk rolled onto up-forward or down-forward (a thumb drifting on
  the d-pad) keeps walking: the diagonal becomes a forward jump only after 5 frames held, a crouch after 6.
- Up jumps on one press, every time the same jump, after a 4-frame takeoff; up-forward and up-back jump that way.
  Held, up jumps again on landing. Punch or kick in the air is a jump attack; a jump clears low attacks.
- Up and a button together is the high attack, not a jump: a button pressed up to 3 frames after up (inside the
  takeoff) or up to 3 frames before it gives the high punch or kick. Down and a button is the low one.
- Hold down to crouch: high attacks pass over a crouch, mids and lows hit it. Down + block is the low guard.
- Tap forward twice to dash in, back twice to step away (the taps need a moment of neutral between them, so rolling
  across the d-pad never dashes). The first foot leads in the direction of travel. Both dashes move for 12
  ticks, with a total commitment of 18 ticks forward or 22 back. The peak speeds in `assets/data/moves.txt`
  set the distance. Bolt covers 99 cm forward or 81 cm back on clear ground. Walls and opponents can stop him early.
- A button or up pressed during a move's recovery is kept for 6 frames and comes out on the first free frame.
- The stick has a dead zone (35 percent) and an 8-way gate whose up, down, forward and back sectors are 50 degrees
  wide, so forward pushed a little high still walks. On the d-pad, left + right together is neutral and up +
  down is up.

Special moves are a stick motion plus their button, shown on the select screen and in the training move list.
Motions are written as numpad directions with 6 forward: `236` is down, down-forward, forward; `236 P` is that motion
then punch. `[4]6` means hold back for half a second, then forward. The super is `236236` with punch or kick (punch only for Grit) and
needs a full meter. Every fighter's moves are listed by `node tools/framedata.mjs`.

A chain works on hit or block: a punch cancels into a kick (or the lunge), any normal into a special, a special into
the super. Hits scale their damage in a combo, and a long combo runs out of hitstun. A fighter knocked into the air takes three more hits at most, then falls through the rest (the HUD says JUGGLE OVER).

## Tempo

Move left once from Bolt to choose Tempo. His guard rocks to a beat. Use Toe Snap over a low guard, or drop under a high strike with Split Drop. In Arcade, fight the other four fighters before your mirror match.

| Move | Facing right | Effect |
|---|---|---|
| Toe Snap | ↓ ↘ → + kick | Rise onto one toe and snap a high kick. |
| Split Drop | ↓ ↙ ← + punch | Drop into the splits and land a low punch. |
| Floor Spin | ↓ ↙ ← + kick | Sweep twice and knock down on the second beat. |
| Windmill | ↓ ↘ → ↓ ↘ → + punch or kick | Spend a full meter on a six-hit spinning finish. |

Reverse left and right when facing left. The wide select screen shows the two starting orientations side by side. Hold a charge direction for half a second before switching direction.

## Training mode

Press punch on the select screen to switch Versus to Training. It shows the last move's name and height, whether it hit, was blocked, parried or ducked, its startup, active and recovery frames, the frame advantage, the damage and combo, and your recent inputs (direction digits with P, K and G for punch, kick and block). A move list for your fighter sits on the right. Keys: F or left-stick click cycles what the dummy does (nothing, stand, block, block low, jump, block everything at the right height, play like the computer), B or right-stick click shows hitboxes (blue: hurtboxes, red: hitboxes), R resets, Tab returns to the select screen.

## First hit regression

Use Cartwheel Engine v0.227.0 to search for a clean opening hit. The
scripted match starts with Bolt at 920 HP and the opponent at 950.
The search tries walking, punching and kicking. The test replays the
winning inputs, checks both `sim.hp[0]` and `sim.hp[1]` on every frame
and expects the first 60 damage on frame 187. Removing the kick must
fail the same health check with the opponent still at 950.

On Linux, use a v0.227.0 engine source checkout with its dependencies
fetched (`scripts/fetch-deps.sh` in that checkout). Run from this
repository's root, adjusting the engine path as needed.

```sh
cmake -S ../cartwheel-engine -B build/health -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCW_PROJECT_DIR="$PWD/games/fighter" -DCW_PROGRAM_TABLE_CHECK=OFF
cmake --build build/health --target fighter_test -j 6
node games/fighter/tests/first-hit.mjs
```

This separate build uses CPU simulation only. It skips shader table
validation and leaves the pinned SDK and shipping build alone. Each
run prints a new directory under `build/health` with the search plan,
recorded inputs, traces and no-kick control.

## Tools

- `tools/framedata.mjs`: the frame data table from `assets/data/moves.txt` (`--json`, `--csv`, `--fighter id`), and a checker. The file is the one the game reads: edit a move, run the tool, play it.
- Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs specials node tests/fighter-specials.mjs` after building `fighter_test`. The GL and WebGPU runs play 16 specials. Tempo’s four moves also check both heel and toe clearances through the return to guard. They measure the drawn head, chest, hands, knee and ankles on the move clock to catch mismatched poses, slipping feet and a spin that reverses during recovery.
- Run `node tests/fighter-fingers.mjs` after regenerating the fighters. It checks the fingertip joints, skin weights, nails and matching edges on the fingerless gloves and wraps. Run `tests/fighter-punches.mjs` and `tests/fighter-throws.mjs` through the GPU suite to check thumb clearance, the closed fist, Mara’s open palm and finger curl during lifts.
- Run `node tests/fighter-sockets.mjs` after regenerating the roster. It checks that each eye is covered from the temple and the centre of the pupil faces out through the lids in the rest pose.
- Run `node tests/fighter-beard.mjs` after changing Grit’s face. It checks the central beard weights and the clearance below his lower teeth as the jaw opens.
- Run `node tests/fighter-soles.mjs` after regenerating the fighters. It checks the exported heel and forefoot against the points used by the leg solver and verifies that each sole moves rigidly with its foot.
- Run `node tests/fighter-obi.mjs` after changing Bolt. It checks both belt chains, the skin weights at each bend and the stripes on the free ends.
- Run `node tests/fighter-shoulders.mjs` after changing Grit. It checks that the exported chest connects to both arms and that adjacent triangles agree along the shoulder seams. It also checks that the outer edges of the trunks tuck inside the belt.
- Run `node tests/fighter-kneepads.mjs` after changing Grit’s legs. It bends the exported mesh in five-degree increments and checks the centre of both knee guards for layer intersections.
- Run `node tests/fighter-ponytail.mjs` after changing Mara. It checks the position and spring weights of her strands against the solid ponytail, leaving the tips free to fan out.
- Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs feet node tests/fighter-footwork.mjs` from the repository root after building `fighter_test`. The GL and WebGPU replays measure Bolt's ankle positions while he walks, makes a short retreat, backs into a wall and pushes the dummy into the opposite corner. The test checks that planted ankles move less than 3 mm per tick, that the short dash still lifts both feet and that a blocked dash keeps them down.
- Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs jumps node tests/fighter-jumps.mjs` after building `fighter_test`. The replay checks both feet through takeoff and landing, then measures jump punch and kick reach and follow-through for all five fighters.
- Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs guard node tests/fighter-guard.mjs` after building `fighter_test`. Both seats move from standing guard to low guard and crouch with each fighter. The replay measures ankle drift, hand height and hip drop, then checks how Mara absorbs a blocked punch and recovers.
- `tests/run-simtest.sh`: plain-C rules tests (every direction + button gives its move, move lengths and frame advantage equal the table, the high / mid / low guard triangle, parries, guard breaks, held walks through d-pad drift, one-press jumps, up + button highs, buffering, motions, combos, throws, rounds, determinism) and a computer-vs-computer soak that prints win rates per fighter and per pairing, round length, comebacks, and how often parries, guard breaks and ducked highs happen.
- `tests/run-rulescheck.sh`: plain-C checks of the rules against the fun rubric, the simulation only, no window or GPU: no degenerate move over the whole move table, an exhaustive combo search for infinites per fighter in the middle and both corners, every move at every timing around wakeup against every answer, bots restricted to one move class against the field, the computer against every one of those bots and against a varied player, comeback rates, cross-ups. Each check has a control that breaks the table or a copy of the rules and must fail. `controls` or `checks` runs one half.
- `tools/frame-trace.mjs`: frame times from a profiler trace (the select-screen stutter check).
- `tools/make-textures.mjs`, then `tools/make-characters.mjs` (the fighters; `crowd` for the spectators) and `tools/make-world.mjs` (the stage backgrounds): regenerate the models in assets/models.
- `tools/make-stages.mjs`, `tools/make-grade.mjs`, `tools/make-audio.mjs`, `tools/make-calls.mjs`, `tools/make-gate-script.mjs`: regenerate the stage lighting, colour grades, sound and the gate scripts.
- `tools/blender/pose.py`, `tools/blender/lineup.py`: check renders of the fighters in Blender (CPU).

## How it is built

`sim.c` is the rules: integer, 60 ticks a second, no renderer. Every move has startup, active and recovery frames, a hitbox, a hurtbox extension and stun values, all in `assets/data/moves.txt`. Inputs go through the engine's command buffer and motion matcher (`cartwheel/motion.h`), the camera through its framing helper (`cartwheel/framing.h`). `chars.c` loads each fighter's skinned model once at start-up (a glTF resource; every fighter on screen is an instance of it, so picking fighters on the select screen loads nothing) and poses its bones from the simulation (including the fingers: fists, open hands for grabs and palm strikes), so animation timing is the frame data; the joint positions are the ones the hitboxes were drawn against. Hair and headband tails swing on the engine's SpringBone3D (kept out of the head, neck and back), and a long coat hangs on bone chains the engine moves in skirt mode (kept outside the legs, lying along them when the fighter is down); `secondary.c` wobbles bellies on a spring of its own and gives skin, cloth, hair and leather their shading. `stage.c` loads the stage background and runs its ambient life (rain, steam, petals, flickering neon, swaying lanterns, turning fans) and the rim lights; `crowd.c` the spectators. `fx.c` has the hit effects, including shockwaves that bend the picture on heavy hits, supers and knockouts.
