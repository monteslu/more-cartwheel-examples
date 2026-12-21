# Street Toughs

![Rook, Mika and Jet land a six-hit combo outside Neon Arcade](../../docs/screenshots/brawler.jpg)

Street Toughs is the game in `games/brawler/`. One to four players fight through four street stages on one shared scrolling screen. Walk along the street
and up and down its width, fight a crowd that surrounds you, break crates and barrels for food and weapons,
beat a mini boss and a boss at the end of every stage.

All four heroes and fourteen other characters have individual facial shapes.
The [shared face generator](../../scripts/faces/README.md) fits Google GNM
Head geometry to each rig offline. The cart contains the finished models
and the [Apache 2.0 notice](assets/GNM-LICENSE.txt).

![Mika on the Street Toughs selection screen](art/shot-5.jpg)

## Controls

The game reads pads only and names no keys: every wasmcart host maps the keyboard to pad 0 with its own keymap.

| Action | Pad |
|---|---|
| Move | stick or d-pad |
| Attack (three hit combo) | left face button |
| Heavy kick | top face button |
| Jump (attack in the air: flying kick) | bottom face button |
| Grab | right bumper |
| Spin move (costs a little health, won back by the blows that land in the next 4 s: the green on your bar) | left bumper |

Grab a body in front of you, then Attack to knee it. Three knees hoist it overhead and throw it forward, or hold the stick
away from it and press Grab or Kick to throw it over your head behind you. A thrown body knocks down every enemy it hits and
smashes crates and barrels in its way.

The combo toolbox: tap a direction twice to run, and Attack while running for a running kick. Kick after the second punch of
the combo is a launcher: the body goes up and takes your blows in the air (a juggle). Turn round onto someone behind you
and Attack straight away for a backfist. Attack over a body on the ground, with nobody standing in reach, to stamp on it.
Enemies just off your lane are reached: a blow steps across onto the one it is aimed at.

Walk over food, coins and weapons to pick them up; you can reach them from a step to either side.

Before the first stage each player picks a fighter (left and right, Attack to be ready). A pad that joined and is never
used does not hold the others up: once someone is ready it is counted down and left out, and it can drop in during play
by pressing Attack. Each stage ends with a grade for its time, the damage taken, the best combo and the lives lost.

## The fighters

Rook (strong all-rounder), Mika (the quickest), Jet (reach and pace) and Dolly, a big docks mechanic and the grappler: the
slowest and hardest to stop. She grabs from further off, holds on through a jab, throws hardest; a double-fist hammer ends her
combo, she kicks with a headbutt, and her special is a running clothesline.

The four playable characters shuffle in guard at low speed, walk with a brief overlap between steps and run
with both feet leaving the ground. Stick pressure, lane direction and dashing determine travel speed. When the
gait changes, the new clip starts at the same point in the step cycle. A light backward nudge reverses the
shuffle without turning the fighter around. Crossing the street uses a guarded sidestep. At the curb,
only the part of a step that fits inside the street drives the animation. Attack timing stays the same.

Thirteen enemy types choose between a shuffle, walk, run and sidestep using the distance
the crowd actually moved them each tick. Slowing down near another body shortens the step.
A retreat runs the cycle backwards. Small corrections at rest leave the character in guard.
The Creep retains his dragging gait. Reactions and special moves keep their own timing.

Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs lanes node tests/brawler-lanes.mjs` from
the repository root after building the cart. The replay checks all four heroes on GL and WebGPU.
It measures heel and toe travel during starts, steady strides, lane changes and stops, and checks
that the shoes stay above the pavement. A change of gait takes the ankle transforms from the last
displayed pose. The support leg catches the weight for three ticks while the other leg swings.
Both return to the incoming stride within ten ticks. Reversing direction uses the turning step.
The 5 mm per tick limit excludes changes of direction while clips blend.

The generator solves the knees and ankles against the ground as the pelvis turns. The shoe rolls onto the
heel and off the toe, with the ankle moving around each contact point. The shoulder
pivot advances ahead of a punch, while the trailing heel lifts and the toes stay on the street. Two small contact
shadows follow each player’s soles.

Tap Attack in mid-stride with either foot forward, then repeat while reversing.
The punch starts from the last displayed ankle positions. The supporting leg
takes the weight while the other shoe steps into the lunge. The shoulders
return to the authored attack before the first active frame. Run
`node deps/cartwheel-engine/tools/with-gpu-suite.mjs strikes node tests/brawler-strikes.mjs`
to replay both leads and a turning strike with each hero on GL and WebGPU.

Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs dash node tests/brawler-dash.mjs`
to double tap and attack with each hero on GL and WebGPU. Repeat seven ticks later
in the stride to catch the other leg position. The test measures heel and toe travel
through first contact in world space. During the running kick, Jet's
heel climbs, Mika and Dolly drive down, and Rook rises and settles. The stride solver
keeps the shoes above the pavement during the three-tick blend. The kick holds its
final pose through the return to guard. Check both transitions with live input, as
sampling the exported clip alone misses the blend and any unintended replay.

Tap Attack or Kick in the air. With at least twelve ticks of airtime left,
the fighter extends the rear leg and gathers it before landing. Later inputs
use the lead foot for a shorter kick. The same damage, range and input
window apply to both. Try it just above the street on the way down.

Run `node deps/cartwheel-engine/tools/with-gpu-suite.mjs air node tests/brawler-air.mjs`
to check the transition, the last accepted input, a hit on a live opponent
and the return to guard. The test measures both ends of each shoe through
the landing fade on both renderers.

### Checking strikes under load

Replay a kick and both punches at normal speed and one frame at a time. Look for the shoe and glove
to stay sharp as the fighter’s weight shifts. The short amber trail follows the animated joint through
extension and fades during hit-stop. Check that it clears between hands and when a player respawns.

Run `node tests/brawler-perf.mjs --stages 1 --frames 1440 --bound 5` for the longer Foggy Docks
stress test. The full `node tests/brawler-perf.mjs` checks all four stages on GL and WebGPU with
the earlier effects settings as the control. On the docks, confirm the height fog pass still runs
and that the normal gameplay pass list omits velocity and motion blur.

The benchmark discards the first 240 frames. Each subsequent 120-frame window includes
every CPU 3D render and reports its mean and peak. For a trace of individual frames use
`BRAWLER_BENCH=2` on the native `brawler_auto` executable. CPU render time includes any
first-use shader compilation. The 5 ms gate measures GPU time.

### Checking breakable props

After rebuilding scenery with `node games/brawler/tools/make-world.mjs`, run `node tests/brawler-props.mjs`
from the repository root. It checks the crate straps, bin wheels, front skid and upright barrel against
the placement heights in `src/level.c`. The same barrel rolls across Factory Roof, so the test also checks
both ends through a full turn.

### Rebuilding and checking the playable cast

After making the base textures, run these commands from the repository root.

```sh
node games/brawler/tools/make-characters.mjs rook mika jet dolly
node games/brawler/tools/check-skin.mjs
node games/fighter/tools/body-ratios.mjs --check games/brawler/tools/body-roles.json games/brawler/assets/models
node tests/brawler-heads.mjs
node tests/fighter-sockets.mjs games/brawler/assets/models/{rook,mika,jet,dolly}.glb
```

Each playable hand has a third hinge shared by the four fingertips. The skin check probes
all four pads and checks the bend in the exported guards and punches, including Jet's
open lead and Dolly's clinch. In the generator, trim constant tracks only after retiming
the stride. Keep both endpoints so switching clips resets the previous pose.

The generator bakes the panels, seams and folds from `tools/workwear.mjs` into the four models. The skin check
reads the exported clips back and measures how far each planted foot moves after accounting for travel. During
a sidestep, shuffle, walk or run it tracks the heel and toe as the shoe rolls. On standing guards, punches, kicks and
landings it checks the support ankle and sole clearance. Each measurement must stay within 6 mm in
the rig’s coordinate system. When a ground probe is within 1 mm of the street, the lowest exported tread
vertex on that shoe must also be within 2 mm of the street. The head and garment tests check the full cast and deliberately malformed controls.

The playable rigs use separate shoulder, elbow and knee joints that rotate halfway through the bend.
The shoulder joint also follows the upper arm’s translation as the fighter reaches forward. The skin check
samples both elbows from the exported mesh and requires at least 90% of the rest radius at the point of
the elbow. The shoulder pivots must stay within 0.1 mm of one another through the clips. During each
punch, the front of the striking shoulder must retain at least 85% of its depth in upper-arm coordinates.
The check samples Rook’s sleeve and the exposed skin on Mika, Jet and Dolly. After physics
or inverse kinematics changes the pose, `src/rag.c` updates the same joints before drawing.

## Who you fight

- Thugs and punks swing and kick; runners charge from a distance; knifers stab.
- Throwers keep their distance and throw bottles along your lane: step up or down the street, or jump, to dodge.
- Guards carry a riot shield on the arm and a baton: punches from the front bounce off (three of them break the guard). Kick, jump kick,
  throw, use a weapon or the spin move, or hit them from behind.
- Bruisers are heavy and do not flinch.
- Hecklers (a red cap that says "Dumb", a grimy tee) wind up a huge haymaker: when he turns his whole body away
  and a red ring shows at his feet, step out of his lane. It knocks you down if it lands, and he stumbles after it, so
  punish the miss. Now and then he lowers a shoulder and barges along the lane from a few steps away.
- Creeps, pale men in long trench coats, fedoras, old white briefs and dark socks, enjoy being hit: a light blow does not stop them (it even does them
  a little good) and they grin with pleasure. Kick them, throw them or use a weapon. They lurch up, beckon you in and
  throw the coat open in a lunge that staggers.
- No two of a kind look alike: every thug, punk, runner, knifer, bruiser, thrower and heckler walks on with his own skin
  tone, hair and clothes (the riot guards keep their uniform).
- Each stage ends with a boss with three phases. At two thirds and one third of its health it stops, roars, calls
  help and comes back with a new move. Heavy blows (slams, spins, charges) show a red ring on the street while they
  wind up: get out of it.
- The bosses, stage by stage: the Foreman (the alley), Arthur (the docks: a greaser who jabs from a boxer's guard,
  snaps his jacket open into a backhand, charges shoulder first, stops to comb his hair or give you a thumbs up, and
  from his second phase walks over to the jukebox on the pavement: when he raises his fist and its lights flicker, get
  ready to jump. He thumps it, his song starts, he gets quicker for a few seconds, and a shockwave runs out along the
  street from it: anyone on the ground when the ring reaches them is knocked down. Jump over it), the Matron (the arcade,
  where the Ringmaster also runs the floor as a mini boss halfway through) and the Colossus (the roof).

Blows draw blood: spurts that land on the street, splashes on the walls and crates, bloodied faces, fists and weapons, and
pools under the fallen (stains fade after a while). Faces show it too: the big men look scared when they are hit, the
little ones furious.

Anyone knocked down falls loose: the body tumbles, hits the street, the kerb and the crates, and gets up from where it
lies (face up or face down). The fall is only for show: how long a body stays down is the same every time.

Enemies never hit you from outside the picture or before they have walked in.

## Run

`brawler_auto` is the same game with bots playing, for tests and screenshots. Its debug commands: `stage N`,
`wave N` (4 is the boss), `players N`, `spawn <kind> [dx dz]` (15 is the heckler, 16 the creep), `pose <ent> <clip> [t]`, `bone <ent> <name>`, `knockat <tick>`, `hurtat <tick> <enemy> [knock]`, `botdmg <k>`, `item <kind> [dx dz]`, `cam`,
`freeze <0|1> [turn]` (turn: how far a frozen body turns from the camera, 1.57 side on), `knockdown`, `blood <dx> <dz> <kind>`.
Environment for native runs: BRAWLER_STAGE, BRAWLER_PLAYERS, BRAWLER_CROWD, BRAWLER_TURBO (ticks per frame), BRAWLER_KNOCKALL (everyone down every N ticks),
BRAWLER_SOAK (a lost stage is retried), BRAWLER_SEED (another match from the same rules), BRAWLER_LOG (status lines), BRAWLER_BOTDMG (bot damage factor, 3 by default).

`node games/brawler/tools/soak.mjs --exe <brawler_auto> --pak <brawler_auto.cwpak> --players 4 --minutes 30 --all-stages`
runs a soak on software GL and checks it (crash, NaN, token leak, unfair hits, stalls, memory, every boss).
`node games/brawler/tools/boss-ttk.mjs --exe <brawler_auto> --pak <brawler_auto.cwpak> --players 1,2,4 --seeds 6` times
every boss fight (seconds shown and blows landed) with the bots at a fighter's real damage.

## What it is for

It exists to test the engine: skinned characters with a shared clip library, the navigation crowd (enemies steer
and avoid each other; an attack-token pool decides who may hit), GPU particles for hits, dust and debris, a clustered
light pool for flashes, and the game shell. What the game found missing went back into the engine as generic features.
