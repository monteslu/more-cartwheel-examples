# jetski

For the standalone PSP build, see [Jetski for PSP](https://github.com/monteslu/cartwheel-psp-demos/tree/main/games/jetski).

A wave racing game in five places, each with its own water, land and light. Six riders race three laps. The water is the
track: it moves, its swells throw you into the air, and on each course it changes as the race goes on.

The camera cuts from the title demonstration to the starting grid so
you can see your craft as soon as the countdown begins.

Crater Atoll starts in a lagoon. The usual choppy weather sends swells across
the starting straight. Water settles near the ramp faces and on the sheltered
northern return. Choose Calm for a smoother ride. The wave height under the
craft drives both the ride and the visible surface. All five graphics presets
show the submerged hull and legs. Very Low, Low and Medium save GPU time by
rendering the underwater view at lower resolution.

Press the left shoulder button to cycle from chase to rider-eye to wide chase.
Each player can switch independently in split screen.

| Rider-eye on Crater Atoll | Wide chase in the fjord |
| --- | --- |
| [![Rider-eye](art/shot-6.jpg)](art/shot-6.jpg) | [![Wide chase](art/shot-7.jpg)](art/shot-7.jpg) |

Keep the launcher gallery at six shots. The wide view covers Cold Sound,
so the [standard chase view](art/shot-5.jpg) stays in the documentation.

[![A waterfront hut on Crater Atoll](../../docs/screenshots/jetski-hut.jpg)](../../docs/screenshots/jetski-hut.jpg)

The close-up uses the in-game inspection camera. Look for timber braces,
shutters and the layered thatch along the eaves.

With the playable cart built, run `node games/jetski/tools/make-views.mjs`
through romdev. Review the camera sequence and close-ups in
`out/gate/new-views`. Copy `shot-6.jpg` and `shot-7.jpg` into `games/jetski/art`
and `jetski-hut.jpg` into `docs/screenshots` after review.

Status: five courses in three weathers, two craft, a computer racer field, one or two players. The menu offers four modes:

- Championship: a week of racing, one course a day, points by place. The week's forecast shows each day's weather before it starts, and each day you pick which of the courses left to race, so you can save a course for the day whose sea suits it. The first day races at the pace the courses always had, and the rivals get a little quicker each day after. Each race after the first lines up by the last one's finish, the winner at the front; the grid says where you start. Every race ends on the podium: a judges' pier beside the finish where the first three park on its tiers with their arms up, before the results.
- Time trial: you alone on the course and in the weather you choose, keeping your best time.
- Stunt: two minutes alone on a course you have raced, scored on tricks. Tricks chained within three seconds of each other build a combo (the multiplier rises half a step a trick, up to four); a perfect landing and long air add to it, and a wipeout loses what the combo had not yet banked. The same trick again within your last five pays half as much each time, so a varied run scores best. A gold ring hangs over each ramp's jump at the top of its arc: fly through it for 600 more in the combo. Bronze, silver and gold medals come at 10000, 25000 and 45000 points. The best score on each course is kept, with its medal.
- Free roam: a course you have raced to the line, alone, no buoys and no clock. Pause to leave.

Two players race a championship on a split screen (Players on the title menu): the second rides on the second pad, each sees their own view and HUD, and a second pad left alone for 6 s in a race is ridden by the computer until it presses again. With two players there is no race radio and no lens drops.

Difficulty makes the sea bigger and adds buoys: every second one on Easy, three in four on Normal, all of them on Hard.

## Weather

Every course runs calm, choppy or in a storm. The swell and the chop rise and fall with it, the wind blows harder, and the sea stands higher on the shore the rougher it is. A calm is glassy, mirroring the land and the sky, and shows the rocks and shoals by the line: they stand out of the water and they are solid. A rough sea covers them and you can ride over. A storm is dark, heavy water under a low sky, rain on the surface, spume blown off the crests and lightning that swells and fades. Each course has one way that only some seas allow, and the course card before the start says which today:

- Crater Atoll: a short way through the reef past the lighthouse, awash in a chop or a storm, standing out of the water in a calm.
- Cold Sound: the arch through the headland, opened by the falling tide in a calm or a chop; in a storm the surge fills it and it stays shut.
- Red Reach: a red rock slab off the line, a jump once the flood is up to its foot (a storm).
- Iron Quay: a sunken barge whose deck the swell washes up in a chop or a storm: ride it for a jump.
- Gale Bank: a wreck's deck the storm runs up: ride it for a jump; in a calmer sea its foot stands clear of the water.

The computer riders take an open way and keep off a shut one and off rocks that stand out of the water.

Once a race each course sends a set of big waves through the pack: a cliff falling into the atoll's sea, rock breaking off the fjord wall, a flash flood down the river, a ship's wake rolling into the port, a rogue set on the open sea. The waves are in the water itself: a band of the sea where the swell stands up to 1.7 m higher moves across the course, and every craft rides it. The screen warns that it is coming, the minimap shows the band, and the pad rumbles under it; the camera never shakes.

## Camera views

The original chase view is the default. Cycle to the view through your
rider’s visor, then a wider chase view, then back to the original. Each
player controls their own camera. During a trick, dive or spill, the
visor view cuts back outside until the rider recovers.

## How to ride

| Pad | |
|---|---|
| Left stick, d-pad | Steer and lean into turns. In the air, nudge your landing left or right |
| Stick down | Lean back: a tighter carve that costs speed. Throw it forward at a crest to jump higher |
| South face button, right trigger | Throttle |
| West face button | In the air: a barrel roll, a back flip with the stick pulled back, a front flip with it pushed forward |
| North face button | In the air: kick a foot out |
| Left shoulder | Cycle between chase, rider-eye and wide chase views |
| Right shoulder | Fire a turbo, when you have one |

The game reads pads only and names no keys: every wasmcart host maps the keyboard to pad 0 with its own keymap.

Buoys mark the course: tall masts over the swell, each with a board whose arrow points the way past it. Pass each one on the side its colour and the arrow show: orange-red on your right, yellow on your
left. The next one stands larger than the rest, and an arrow on screen sits over it with the distance, or at the screen's edge pointing to it when it is out of sight. Ride back along the course and the game says so. Each one passed lights an arrow and raises your top speed, five at most. Miss one and they all go out.
At full power every clean buoy and every trick charges a turbo, up to three in hand, shown by the chips over the arrows. A turbo in hand is a risk: pass a buoy on its wrong side and the store empties (the chips flash red and the screen says TURBO LOST). Five misses end your race, and the dots under the lap count show how many you have. So do five seconds away from the course,
with a warning counting them down. Too much stick scrubs speed, and a long hard slide throws you off. The game does not nag: the same mistake made again within a few seconds is answered quietly, and after that only by the miss dots.
Big ramps stand on piles along each course, some on the racing line and some off it: timber slipways on Crater Atoll, Cold Sound and Red Reach, painted steel in the port and on the open sea. Two masts at each one's lip carry chequered boards and amber lamps, so a jump reads from far down the course. They do not move: the sea comes and goes on their legs, the swell is held down around them, and the same approach gives the same jump, well over two seconds in the air, long enough for a trick. Each press of the trick button is one trick; land mid-trick and you are off the craft. From the side or behind a ramp is a wall.
Steer early in a jump to move your landing a little to either side.
The strongest correction comes just after takeoff. Release the stick to
hold that line. Land level for a small bounce that grows with the impact.
A nose dive or a wipeout still has its usual consequences.

Four of the courses have a bigger ramp or two for far more air, close to three seconds. Push the stick forward in the air and the nose follows your line down: come down steep like that and you pierce the water, go under for a moment and come back up still going. Tail first, or dropping nose down off your line or straight down, throws you off. Landing straight keeps your speed and a long clean landing gives you a shove; nose down costs you most of it, and leaning
back on the way in saves some. Start or Esc pauses, with restart and quit.

On the grid a rev gauge under the count fills while the throttle is down. Press it so the gauge is still green at the
light and you get a rocket start; held from the first beat it runs into the red and the pump bogs for a moment at the
light (let go and press again to clear it). Lean back as you come down nose first and you keep most of your speed; the
first time a landing like that costs you, the screen says so. The stick eases in: half over turns a quarter as hard, so a
small correction stays small, and the d-pad is full on or off. Your craft settles into the water off the plane and rises
onto it at speed. The race's big moments (a lap, the last lap, a turbo, a trick) are stamped across the picture and fade,
one at a time, and over the line the top three throw their arms up. The standings run down the left, every rider in
order with their colours and the gap to you. Rain and the spray of a hard landing bead on the camera's lens and run off.
The menu's Steering assist lets the computer steer the racing line while the stick is let go; your own steering
always wins. Close shaves past a mark, ten clean marks in a row and a slipstream behind a rival each pay into your turbo
or your speed.

Schools of amber fish feed beside the racing line. Near a player, each fish follows the wave beneath it.
Their backs flash above the surface at different times. They scatter when a craft approaches, leap clear
one after another and regroup behind it. Gulls rest on the beaches near the line, or on the water where there is no beach, lift off as the racers pass, wheel overhead and come back
down (`sw life 0` takes them all away). None of them is in the way or changes the race.

## The riders

![Cruz seated at the starting grid at Crater Atoll](../../docs/screenshots/jetski-rider.jpg)

Watch a racer at the grid and through the first turn. At rest the riders
glance around and breathe at different rates. Under power their elbows bend,
their heads turn into the corner and their helmets stay steadier than the
hulls. Seated riders shift weight to the footrests as they accelerate.
The stand-up rider’s gloves follow the hinged pole.

The menu's Rider row picks who you are, from six: Cruz, Marlin, Kestrel, Tide, Juno and Reef, each in their own colours
and build, with bars for acceleration, top speed, handling, tricks and weight. The ratings change the ride: more
acceleration is a stronger pump, top speed a higher ceiling, handling a quicker turn, tricks a faster rotation, and a
heavy rider holds on through a bump a light one goes over in. Every rider's bars add to the same, so each wins somewhere.
The other five race against you, each on their own ratings.

## The craft

![Stand-up race craft accelerating across the lagoon at Crater Atoll](../../docs/screenshots/jetski-standup.jpg)

The menu's Craft row picks what everyone rides, you and the computer racers alike, and the game remembers it.

- Sit-down: a runabout you sit astride. Stable at any speed, the faster of the two on a straight, wider in a turn. In the air: barrel roll, back and front flips, a kick out.
- Stand-up: plant your feet on the padded tray and lean forward over the hinged handlepole. Look for your number on the low engine cover and both sides of the hull. It sits low and rocks at a standstill (you kneel in the tray until it moves) and only planes at speed; it tops out lower but answers at once and turns far tighter, carved by leaning; a hard slide or a crooked landing throws you off sooner. Tricks of its own: on the water at speed the trick button drives the nose under for a submarine and the kick button puts you up on the hood for a pole stand; in the air a barrel roll, a back flip, a flat spin (stick forward) and a superman (kick), all quicker to turn than on a sit-down.

| Pad | Stand-up only |
|---|---|
| West face button | On the water at speed: submarine. In the air with the stick forward: flat spin |
| North face button | On the water at speed: pole stand. In the air: superman |

## The courses

- Crater Atoll: a warm evening on a volcanic atoll, thatched huts on stilts along the lagoon and a jetty by the line home: out of a pale lagoon, through a gap in the reef, open swell round the sea stacks and back in over the north pass. The sea builds and the tide comes in.
- Red Reach: noon on a river in a red sandstone canyon, under an old timber trestle, round a mesa, cactus and fallen rock on its banks. The current runs one way down the valley: fast with it, a slog against it in midstream, slack at the banks.
- Iron Quay: a working port at night, cranes, stacked containers and lit windows on black water. A tanker under way crosses the course and its wake throws you.
- Gale Bank: a squall on the open sea, rain and lightning, a rig and wrecks. The swell starts big and keeps building, so the last lap is the biggest water in the game.
- Cold Sound: a grey morning in a granite fjord, open to the ocean at its west end, red boathouses on stilts and fish racks along its shore. The tide falls through the race: while it stands high a drowned arch shuts the cut through the headland, and once there is room under it, it is the short way home.

A course is a definition in `courses/<id>.mjs`: track, ground, paint, wave mask, scatter, ramps, sea, tide, light and sky, and its hook. `tools/course-lib.mjs` says what each part does. To add one: write the definition, add it to `LEVEL_ORDER` in `tools/make-course.mjs` and raise `LEVELS` in `src/game.h`, then run `tools/make-course.mjs` and rebuild. `tools/course-look.mjs` shows it from the race camera, and `tests/jetski-handling.mjs` checks the computer riders get round it.

## How it is made

Run `node tests/jetski-waterline.mjs` with the built cart through romdev
on GL and WebGPU. The test lowers the rider until the water crosses the
shins. It compares four moments on Crater Atoll, Red Reach and Iron Quay
against the same views with the water or the racers hidden. See-through
depth remains course-specific, including 0.08 m on Red Reach.

Run `node tests/jetski-camera.mjs` to compare the full and thin spray
at the same speed on the High preset. Both runs use a fixed seed and
60 Hz clock. The gallery captures also use High so that GPU load
cannot change the effects between courses.

Run `node games/jetski/tools/make-models.mjs --rider-only` from the repository
root to regenerate the skinned racer. `tools/rider-kit.mjs` bakes the suit,
helmet and vest maps. The six bibs share the stand-up number artwork.
Only the bib for the current seat draws. Its skin weights follow the foam
panels. The gloves curl around the bar axis and the boots use the same
ankle joints as the pose solver.

After building the cart, run `node tests/jetski-riders.mjs` through romdev.
The test captures the cast, both craft, consecutive moments in the chop
and all three camera modes in `out/jetski-riders`. It checks for missing
shader programs and measures stand-up hand and boot contact. Pass
`--gl` or `--webgpu` to check a single backend.

To tune the trail behind the craft, adjust the last argument to
`cw_water_wake` in `src/fx.c` for foam and leave the impulse alone.
The Water node in `assets/main.cwscene` sets how the trail spreads,
breaks up and fades. Red Reach paints the wet bank in `courses/canyon.mjs`.
Run `node games/jetski/tools/make-course.mjs canyon` from the repository
root after editing the course. Check that the track, buoys, ramps and
height data stay identical for a visual change.

- The course comes from `tools/make-course.mjs`: heights, painted ground, the wave mask (the swell dies in the lagoon's
  shelter and on the shoals), palms, track and buoys. `tools/make-models.mjs` makes the rider, the buoys and the
  palms (`tools/standup-model.mjs` the stand-up, its number plates and decals included). The sit-down craft is a generated model (`art/craft-source.glb`, see CREDITS) that `tools/make-craft.py` (headless Blender) levels, scales, decimates and splits into the materials that take each racer's colour; `tools/make-art.mjs` captures the launcher art from the cart. `tools/make-effects.mjs` paints the sky. `tools/make-audio.mjs` makes every sound and the music.
- Tall slopes go through `tools/cliff-forms.mjs` after a course's height function: spurs and gullies down the fall line, beds of harder rock standing out as ledges, a pass of water erosion, and a record of where water runs. A course's paint uses those to choose between several graded photo scans, so a wall has big masses, beds and wet streaks as well as near detail. `tests/jetski-cliff-structure.mjs` measures big shapes against fine grain from a distance.
- The craft is four probes on the water (`src/sim.c`): the surface it rides is exactly the surface drawn, through
  `cw_water_sample_at`. A crest throws it up and the surface falling away leaves it in the air: no jump code.
- The rider (`src/rider.c`) has no animation clips. Every bone is posed each frame from what the craft is doing.
- The palms, pines and shrubs lean and sway in the weather's wind on the GPU (the engine's foliage wind, `src/view.c`): a breath in a calm, a sway in a chop, a hard lean with gusts running through the grove in a storm.

`jetski_auto` is the same game with a computer rider, for gates and screenshots.

### Checking the stand-up

From the repository root, run `node tests/jetski-profile.mjs --gl` or
`--webgpu` with a development cart and romdev on a GPU worker. The test saves
four views of the moving craft and a chase frame in `out/gate/jetski-profile`.

Run `node tests/jetski-waterline.mjs --stand --course 0` to check the
stand-up at its natural riding height on Crater Atoll. It compares the hull
through the water at four points in the swell against the same views with
the water hidden and with the craft hidden.

For a release cart, run `REQUIRE_WEBGPU=1 WASMCART_WGPU_VALIDATION=1 node tests/jetski-libretro.mjs /path/to/lr_frontend /path/to/wasmcart_libretro.so /path/to/jetski.wasc`
with the core's Dawn library alongside it. Add `--title-only` for the saved
start alone. The test creates its own save and checks the stern below the
rider at frames 120 and 180. Loading a saved Stand-up selection used to leave
the meshes hidden because their cached detail level already matched.
Switching craft in the menu before checking the demo masks that bug.

## Tools on the CPU

`tools/shot-cpu.sh`, `tools/run-cpu.sh`, `tools/sim-check.mjs` and `tools/programs-cpu.sh` run on a software rasteriser, for
work when the GPU is busy: a frame, a whole race as a text trace, what the race did, and the program table.

From the repository root, run `node tests/jetski-ramps.mjs` to check
ramp clearance, jumps, landings and computer riders without a graphics
device. The ramps, ramp-reach, races, landing-fair, ram, bigramp,
trick-mash, steer, deep, draft, cast, rivals, trick-value and rings checks use the engine's fixed-clock CPU simulation. They
retain the same inputs, frame counts and gameplay assertions. Set
`JETSKI_RENDER_CHECKS=1` on a graphics test host to repeat them with
software GL and save final frames where the check requests them. Use the dedicated
rendered checks for rider poses, camera framing, water and HUD behavior.


The air check runs through romdev with a fixed 60 Hz clock and seed.
It samples recovery 150 ticks after the first resurfacing. Brief hops
on later waves do not restart that interval. A second full jump or a
sample on the wrong tick fails the check. The kick and no-kick pictures
use their own shorter 30-tick follow-up.
