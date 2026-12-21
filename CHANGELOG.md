# Changelog

## Jetski PSP 0.1.0 preview

- Add an experimental PSP edition of Jetski. Race against five opponents on five circuits
  in PPSSPP with three water conditions, jumps and boost. The PSP ELF is a
  separate download. The Jetski cart is unchanged.

## 0.70.16

- Fighter and Street Toughs have 32 distinct faces shaped with Google GNM
  Head, including the ringside crowd and street enemies. Refined eyelids,
  brows, reflections and skin tones improve close-ups.
- Taper the brows and preserve the upper lip contour on Mara, Mika, Dolly,
  the Matron and three ringside spectators.
- The offline tools preserve the games’ rigs and facial expressions.
  The carts carry the finished models without any inference runtime.
- Align Street Toughs health bars to whole pixels across native and cart GL.

## 0.70.14

- In Jetski, steering just after takeoff shifts your flight path a little.
  The effect tapers off on long jumps.
- Both craft rebound on level water landings. The bounce scales with
  impact speed and leaves dives, wipeouts and trick scoring alone.

## 0.70.13

- Jetski’s six racers wear panelled wetsuits, numbered flotation vests,
  wraparound visors and fitted gloves and boots. Their heads turn into
  corners and counter the pitch and roll of their craft.
- Seated riders settle onto the saddle at rest and take weight through
  their legs at speed. The changes affect the pose and rider-eye view.
  Controls, race physics and rider ratings stay the same.
- Switching racers now keeps wetness and rim lighting on the active gear.
  Added the missing wet helmet shaders for lower graphics settings.
- At racing speeds the foam behind each hull varies with position and
  leaves more water visible. Wave forces are unchanged.

## 0.70.12

- Jetski starts the countdown behind the racer. The camera could pass
  through ramp supports on the way from the title screen to the grid,
  hiding the rider and hull. Race handling and wave physics are unchanged.

## 0.70.11

This release includes the changes from the unpublished 0.70.9 and 0.70.10 builds.

- At rest, the stand-up sits 14 cm lower so water covers the bottom of
  the hull. The rider and both cameras rise with the craft as it gains speed.

- Jetski restores every stand-up hull when loading a saved craft selection.
  The title demo and races could show riders floating above their wakes.
  Existing saves work without resetting the game or changing graphics settings.
- Rebuilt the stand-up with a longer bow, lower engine cover, padded tray,
  side numbers and a detailed jet pump. Riders stagger their feet and lean
  into the pole. Steering, acceleration and wave physics are unchanged.
- Added a libretro regression test that saves Free roam with Stand-up selected,
  starts a fresh process and checks the rendered hull on GL and WebGPU.

## 0.70.8

- Include alpha-tested depth shaders for Fighter’s hair and Tux Racer’s
  foliage. The previous build failed its release checks on these materials.

- The six launcher screenshots cover all five courses and all three
  camera views. This release includes the changes from the unpublished
  0.70.6 and 0.70.7 builds.

- Nearby fish follow individual waves and spread out as they feed.
  The visibility test compares the same race tick across three replays
  to distinguish the school from moving spray and reflections.

- Fourteen Jetski gameplay checks now use fixed-clock CPU simulation.
  Set `JETSKI_RENDER_CHECKS=1` to compare with software GL.
- Wait for live simulation before measuring the minimap and cliff faces.
  Measure dive recovery from first resurfacing so later waves cannot
  postpone the speed check.

- In Jetski, cycle from the original chase camera to rider-eye and wide
  views with the left shoulder. Each player chooses their own view.
- New waterfront materials and construction details include thatched
  eaves and timber framing on Crater Atoll, red board siding and white
  window frames on Cold Sound, and weathered metal at Iron Quay.

- The starting lagoon on Crater Atoll now carries more swell under the
  racers. The ramps still have sheltered approaches. Choose Calm for a
  gentler ride.
- Jetski keeps submerged hulls and riders visible on Very Low, Low and
  Medium. These presets draw the underwater view at reduced resolution.
- Updated the engine SDK and generated shader tables to v0.263.0.

## 0.70.5

- Jetski riders wear dark webbing over the flotation panels with shoulder
  reflectors and buckles. The helmet and vest pick up cool light in Iron
  Quay and Gale Bank.
- Swell tilts the reflections more clearly. The wake breaks up sooner
  behind the stern and smaller droplets fan out from the hull.
- Red Reach has a ragged wet sand line, more varied rock sizes and
  deeper blue-green channels. The racing line and wave forces are unchanged.

## 0.70.4

- Arena FPS clears the haze over Farmlands so the hills, windmill and distant buildings stand out.
- Street Toughs gives Neon Arcade individual ceramic tiles that catch light from the shop signs.
- Horde Shooter breaks up the Yard pavement with worn lane markings, cracks and puddles. Cooler shadows help the crowd stand out at dusk.

The launcher and README gallery include fresh 1080p screenshots of all three stages.

## 0.70.3

- Party Pack gives Loop Racers a worn racing line, Blast Ring flowing lava patterns and Raft Rush shorter wakes. Added the missing shader variants for indirect lighting in Blast Ring.
- Crawler adds weathering around wall edges and mineral stains across the six dungeon themes.

- Sky Fighter paints fields into the hills, shapes the seams of balloon panels and brightens the flight instruments.
- Tux Racer adds deeper blue shade and warmer highlights on sunny snow. Each remaining life now draws one full penguin inside the counter.
- Co-op Platformer varies the meadow tree silhouettes and gravel, deepens the color of distant hills and improves ability label contrast.
- CI installs the pinned player once and gives Arena FPS, Fighter and Jetski more time to load shaders on the first attempt.
- Fighter has a replay test for the first kick that checks each player's health and repeats the sequence without attacking.

## 0.70.2

- **Jetski** and **Pirates**: a river showcase build (CW_RIVER_SHOWCASE) gives the water a current that carries the rider or the ship, with its speed set by CW_RIVER, plus tests/river.html, an offline page for looking at the water. The release carts are built without it and play as before.

## 0.70.1

- **Every game**: built against Cartwheel Engine v0.129.3, which lets a debug build of a game close without stopping over the models and materials the game still holds, and compiles text drawn with a style written in the call in a debug build. Release builds and carts draw and play as before. Debug builds of Sky Fighter and Arena FPS stopped at shutdown before it.

## 0.70.0

- **Every game with a Graphics page** (all but Pirates, which has no graphics menu): a Display resolution setting in it: Auto (the size the player's host asks for, as before), 720p, 1080p, 1440p or 2160p. On play.wasmcart.org, which asks every game for 720p, a player can pick 1080p or 1440p in the game itself. The page asks before it keeps a larger size and goes back after ten seconds without an answer; menus, HUD and text keep their layout and get sharper, and the choice is saved with the other graphics settings.
- **Sky Fighter**: the guns button on the Settings menu's GRAPHICS row opens the Graphics page, with every setting on its own; left and right still step the preset, and the row shows Auto or Custom when that is the choice.
- **Every game**: built against Cartwheel Engine v0.129.2, which also fixes a stop some frames after the picture was made larger on Low or Very Low in a scene with many lights.

## 0.69.0

- **Coop Platformer**: the cave's back wall sits deeper, so the crystals show behind the path, framed by layers of stalactites and stalagmites. The quartz has distinct faces, the mushroom caps glow at the rim and the mineral seams under the platforms are softer.
- **Tux Racer**: the opening camera faces the start arch with snow rising behind the start pad. Tux's feet stay planted as he walks and his belly fits the slope as he slides, with shaded snow under him on both graphics backends and a contact shadow that fades during jumps. After the finish line he brakes and parks on the snow, and courses that end exactly at the line have room to stop.

## 0.68.0

- **Every game for more than one player** says in its cart how many can play at once (the manifest's `players`), so a launcher or play.wasmcart.org can offer it to several people: four for Arena FPS, Street Toughs, Coop Platformer, Crawler, Horde, Party Pack and Pirates, two for Fighter and Jetski. Sky Fighter and Tux Racer are for one player and say nothing.
- **Every game**: built against Cartwheel Engine v0.128.0, which writes that count into the cart from the game's project.

## 0.67.0

- **Tux Racer**: layered ridges, snow-covered race gates and route flags line the courses, and the dial shows speed and jumps separately. Terrain keeps its depth when the quality drops from Ultra to Very Low.
- **Coop Platformer**: the five meadow levels get branching trees, layered hills, grass, roots and soil.
- **Arena FPS**: recessed crates and banded drums on Farmlands.
- **Every game**: built against Cartwheel Engine v0.127.5. On WebGPU, characters whose skeletons differ by a few bones, and morphed meshes of any size, now share shader programs, so new characters cause fewer first-draw stalls (in a four-player Street Toughs fight, new pipelines over the first fight fell from 31 to 10). Water on the Very Low preset no longer logs a false material error when a reflection probe is present.

## 0.66.0

- **Arena FPS**: Farmlands stretches to wooded foothills past the old horizon, with weathered ruins, rock beds along the slopes, worn wheel paths on all eight routes and grit kicked up by the rear tyres. Skyvault's gorge gets fir shelves, exposed rock strata, snowy ledges and anchored cable terminals. The Foundry gets numbered bays, working roof fans and a bridge crane. Courtyard has furnished balconies, rooftop cover and baked village shadows. The Terraces have numbered galleries, wet slate decks and pump bays with working extractors.
- **Fighter**: each challenger has a signature gesture on the select screen and glances at their rival. Five round entrances play out on the countdown, and winners time their faces to their celebrations. All 40 fingertips are articulated, and hair, gloves, belts, sleeves and Grit's beard follow the fighters through every move. The rooftop gets an evening commuter train over the harbour, the dojo opens onto cedar ridges and the night market has its own ramen and arcade storefronts.
- **Street Toughs**: each lead has a distinct running kick and guard reset. Tap Attack late in a jump for a shorter lead-foot kick that lands directly in guard. Strides carry into punches and turning strikes, heroes brace through hits, and the planted shoe holds through lane changes. Foggy Docks has freight stacks and new lighting, Neon Arcade has layered window displays and breakable props, and Factory Roof has a resurfaced service deck. The crowd plants its feet, and health bars match the four players.

## 0.65.0

- **Arena FPS** adds three two-seat vehicle types with their own chassis and handling, led by a full-size pickup adapted from Daniel Zhabotinsky's Conquer '89 Pickup (CC BY 4.0). Capture flags wave and keep team colours readable in daylight. Farmlands gains ridge landmarks and a working windmill above Quarry, and Skyvault's gondolas and alpine skyline are reshaped.
- **Fighter** opens its rooftop over a suspension bridge at sunset. Jumps are anchored and aerial attacks carry through the guard. Shoes and shadows fit the loaded foot, Tempo's dance transitions are grounded, and names, round wins, health and meter read more clearly.
- **Street Toughs** strides turn the hips against the shoulders, and standing kicks carry through contact with their own recoveries. The heroes follow the camera with their eyes and take solo turns on the roster.

## 0.64.1

- **Arena FPS** no longer stops on WebGPU when a four-player match moves from the Foundry to Farmlands.
- The examples build against Cartwheel Engine v0.127.4. The engine now sends large buffers to the GPU in parts of 4 MiB, which fixes the stop above. A light turned down to zero no longer takes one of the places among the lights that shine through volumetric fog, so the lit ones after it show in the fog.

## 0.64.0

- **Arena FPS** opens on Skyvault. Two observatories face each other across an open gorge. Take the high bridge, wade through a rocky spring or cross under the ribbed vault. Farmlands has softer slopes, grass and stony verges. Both teams have new suits and smoother turns.
- **Fighter** adds Tempo, a breakdancer with a toe kick, split punch, floor sweep and windmill super. Mirror matches give the second fighter a contrasting outfit, health bar and effects. The wide select screen shows directional inputs for both fighters, and Arcade now has five fights. The original four fighters get new faces, shoulder movement and jump poses. Neon Alley has new lights and wet paving, and the dojo overlooks a flowering garden and pagoda.
- **Street Toughs** reshapes the four leads and their guards, keeps the planted foot steady through punches and relights the stages.

## 0.63.0

- **Fighter**: all four fighters have new body shapes, faces, clothing and guards. Their shoulders and elbows bend with the guard, their feet plant, and their stride tracks their speed.
- **Street Toughs**: Rook, Mika, Jet and Dolly have rebuilt silhouettes, clothing and footwear. The new guards, foot placement and punch recoveries make it easier to follow a crowded fight.
- **Arena FPS**: both teams wear reshaped suits that flex through the torso. Players lean into changes of direction, and close chase views keep the detailed model.

## 0.62.0

- **Fighter** gets a new rooftop skyline, stage lighting and contact shadows. Fighters plant their feet and match their walking animation to their speed.
- **Street Toughs** adds a ramen counter, awnings and iron balconies to the alley. Revised shadows and player markers make it easier to follow a crowded fight.
- **Arena FPS** gets new steelwork and exposed light fittings in the Foundry. Cool daylight separates the upper structure from the warm work lights at exits.
- The examples build against Cartwheel Engine v0.127.3.

## 0.61.0

- **Show controls: On / Off** in the Settings of arenafps, brawler, coopplatformer, crawler and hordeshooter: Off hides
  the reminder of the buttons each draws during play (arenafps's and brawler's lines at the start, coopplatformer's hint
  line, the line under crawler's floor 1 banner and hordeshooter's opening one). On by default, kept in the save.
  Prompts that ask for something now, the touch buttons and the pause menu's controls always show. The other games
  draw no such reminder, or have menus of their own without the row.
- **Every game on cartwheel-engine 0.127.0** (from 0.126.5), whose one fix for a player is a Water3D that keeps its
  surface object when a graphics preset change rebuilds it. No shader changed, so no program table did.

## 0.60.0

- **Every game on cartwheel-engine 0.126.5** (from 0.92.0). What a player sees from it: the graphics start on Auto at
  High and step down only where a machine cannot carry it (a player's own pick, or a host's preferred preset, still
  wins); the loading screen moves every frame and shows the seconds of a long stage; the engine's rendering speedups
  since 0.92.0 (culling, the depth prepass, shadow cascades, screen-space reflections and occlusion) and its fixes. The
  engine's CHANGELOG lists each.
- **skyfighter no longer stops with a memory error.** It names over 520 debug values, and
  the engine's table held 512: a release cart wrote past it into the effects' state (a memory trap in the cart, at frame
  719 of a run). Engine 0.126.5 holds 1,024. A mission flown for 1500 frames on the release cart now reports all 546 of
  its values and keeps flying, on GL and WebGPU.
- **Every program table generated again** for the engine's shaders (the shadowless twin of every clustered-light
  state; the screen-space G-buffer states arenafps and tuxracer draw), and each game's cart surveyed along Auto's whole
  ladder, the rungs between the presets included (High with shadows Medium, Medium with ambient occlusion off, Low with
  effects Very Low), from the start and switched both ways in play: jetski's table gains the depth state of its far
  terrain on Low with effects Very Low (`depth+instbig+xterrainlow_plain`), which Auto reaches in a race on a slow
  machine.
- **Tests**: jetski-graphics-open's control runs natively with the engine's CW_TEST_QUALITY_MENU_OPEN_PRESS=1 beside
  `sw gfx_open_press 1` (from engine 0.125.0 the graphics page never reads the press that opened it, and a cart cannot
  bring the old page back).
- **Tests** for this engine move: every game's cart surveyed for missing program states at every preset and rung of
  Auto's ladder and every switch between them, on GL and WebGPU through romdev (jetski's one state, above, the only one;
  Tint accepts each of its WebGPU programs); each game's self-playing cart (or its cart) 1200 frames and its cart as a
  player's host loads it, on the release carts through romdev on GL and WebGPU, draw with no missing state, skipped draw
  or GPU error; skyfighter's sortie and crash gates through romdev; cart smoke.

## 0.59.3

- Every game but crawler and brawler starts without a frame that freezes the loading screen: the work its start did in one
  frame (up to 2.7 s on the release carts through romdev) is cut into warm-up steps of a few tens of milliseconds, the
  engine drawing its loading screen and moving the bar between them. The same work in the same order, so every picture
  after the load is the same to the bit (frame 1200 of a deterministic run against the 0.59.0 carts, GL and WebGPU).
  - arenafps: the guns' and the arena's generated textures a band of rows a step, the arena's pieces, the coplanar
    separation a phase a step, a mesh a step, the navmesh. Its start went from one 2.1 to 2.7 s frame to steps of 30 to
    140 ms.
  - fighter: the title's stage, its crowd a member a step, the four fighters' models loaded in the background (their
    loads started one a frame).
  - skyfighter: the landscape a band of rows or a material layer a step, the world in four parts, the fonts a step each.
  - jetski: the course's land a layer or scatter layer a step, every part's models and textures loaded in the background
    first, the sounds in two steps.
  - pirates: the map a part a step (the coast, the volcano, a harbor each, the baked light, the sea), a ship a step.
  - partypack: the sounds in two steps, the hub scene, the hub's board.
  - hordeshooter: the yard floor's 1024 texture a band of rows a step (it was one 0.8 s step), the simulation a step of
    its own.
  - coopplatformer: the title's attract run is built in the warm-up (its first render built it in one 0.4 to 1 s frame),
    its generated materials one a step.
  - tuxracer: its start in six steps (the world's nodes, Tux, his ghost and the skies, the HUD, the sounds, the rest).
- tests/cart-smoke.mjs: a cart whose first 60 frames are all its loading screen (no 3D frame yet) gets the longer run too.
- Profiler scopes on the steps (arena.*, warm.*, view.*, map.*, world.*, scene.*), for the next look at a load.

## 0.59.0

- jetski: the graphics start on Auto: from High, the level this machine carries (a slow machine is down to its level
  within a couple of seconds of the attract race), unless the player picked a quality, which is kept. The green light's
  log line says the level and that Auto chose it ("graphics Medium (Auto)").
- jetski: opening the Graphics page no longer changes the quality. On a machine under 60 frames a second the game runs
  two ticks a frame, and the second tick's page took the press that opened it as accept, moving High to Ultra and saving
  it, so a weak machine drew Ultra from then on. The page now waits for the next frame. A save from before this
  that holds Ultra goes to Auto once (it cannot tell a pick from the slip), keeping its Resolution; a pick made after it
  is kept. A quality picked on the Graphics page is saved when the page closes. Gate `jetski-graphics-open` (control:
  `sw gfx_open_press 1` moves High to Ultra).

## 0.58.2

- crawler: shots leave the weapon, not the feet. With the figures leaning north, a shot drawn straight above its spot
  on the floor sat at the leaning hero's knees; shots, the thrown axes' and hammers' ribbons, hit and swing bursts and
  the ember charm now take the same lean (`view_leaned`), so they start at the weapon's height from every facing. Their
  shadows and lights stay on the floor below them.

## 0.58.1

- crawler: everything that stands (heroes, monsters, upright pickups, spawners) leans 40 degrees north, away from the
  camera, instead of 15 toward it, so on the same overhead screen each figure stands up the screen head first and shows
  its front and height: the heroes show chest, shield and legs, the grotto's spores are rounded bodies instead of discs.
  The camera, the maze, the floor's rings and shadows and the hits on the floor are as before. Launcher screenshots and
  background made again.

## 0.57.0

- crawler: a new look on the same game and the same overhead screen. The floor is now a calm stage under the fight:
  each tileset's floor is new (`tools/gen-floor-textures.mjs`): big stones or plates of nearly one value with thin crisp
  joints and soft wide wear (limestone flags in the crypt, grey-green blocks in the sewers, riveted iron plates in the
  foundry, slate slabs in the grotto, a quiet marble checker in the cathedral, dark basalt with faintly warm cracks in
  the abyss), each at its tileset's old mean colour; the floor's vertex tint keeps to a few per cent (no more colour
  blotches); the torches are baked from 2.6 m up, so they light it in broad washes instead of hot spots (all 120
  floors baked again). A soft dark band a metre wide runs along the foot of every wall, so the maze reads at a glance on
  the quieter floor.
- crawler: the fight leaves its mark. Every monster that dies leaves a stain where it fell, a dark shade of its kind's
  colour (shades and dreads pale ash), and every blast, lobbed bomb, broken wall and fallen spawner a burn
  (`tools/gen-remains.mjs`, two sets of floor splats); they stay for the rest of the floor, up to 1024 stains and 256
  burns with the oldest fading out, and a new floor or a retry starts clean. Debug field `fx.remains`;
  `CRAWLER_NO_REMAINS` turns them off for an A/B.
- crawler: the player panels are framed: a dark plate with its corner cut toward the screen's middle, a thin bronze
  edge, the player's colour down its side, and health as a bar of ten segments under its number (food past the
  starting 1500 shows as a gold line over it). The text keeps its sizes.
- crawler: launcher art made again (the four screenshots, the background and the title screen) from native WebGPU
  renders of the new look; the cover keeps its close view of the heroes.

## 0.56.2

- jetski: the sit-down's stern drawn in the same lines as its bow. The stern 0.56.1 lofted was a box behind the hood:
  flat upright sides, square corners, a plank of a rail and a square trough for footwells. `tools/make-craft.py` now
  builds it from rounded sections (every corner a fillet), subdivided once and collapsed to its share of the
  triangles: the bow's side carries on aft, flaring out from a rounded chine and tumbling home above the rail to the
  gunwale; a strake with a dark underside runs from under the rail behind the hood down to the stern; the rail is a
  thin round bumper, continuous with the bow's, that sweeps round the transom's rounded corners and across the back;
  the hull narrows in plan to a transom about half its beam, raked a little; the footwells have a raised, rounded lip
  and a sculpted floor (dark traction mats as before); the seat's pedestal rises behind it into a rear cowl whose top
  is a dark pad, so the seat runs on over it; the deck is crowned. The kept bow's section eases into these over
  0.32 m, carrying on the way its side runs and with the source's small notch at the chine smoothed out, and the
  borders between the stern's colours stay smooth lines through the collapse. Same 3.1 m length, flat bottom at -0.2
  with the ride plate, deck and dark materials (one primitive each), Bars node and rider fit; about 19,200 triangles,
  and the same file each run. Launcher art made again.
- tests: jetski-craft-models checks the sit-down's stern narrows in plan to a transom with rounded corners (its rail
  2 cm ahead of the transom at most 0.8 of the half beam aft of the hood, 10 cm ahead at most 0.9: 0.65 and 0.81).
  Control: the 0.56.1 hull (git dd48ab6), full width to its square transom (1.00 and 1.00).

## 0.56.1

- jetski: the sit-down's stern rebuilt clean and solid. Behind the hood the generated hull came apart: its side opened
  into a slot under the rail, the black rail peeled away at the back in a loose strip, and the rear deck and transom
  were torn shards. `tools/make-craft.py` now keeps the generated bow, hood console and seat and lofts the rest: the
  last whole section of the hull carried aft (bottom, sides and rail unchanged), easing into a clean deck (gunwales,
  footwells at the rider's boots, the seat's base) and ending in a flat, dark transom over a dark ride plate and the jet's
  nozzle, with dark traction mats on the footwells and the rear deck (which also keeps the chase camera's view of the
  stern from being one big sheet of the racer's colour, whose shading in the chop counted as red flashes on Red Reach). Same 3.1 m length, flat bottom at -0.2, deck and dark materials, Bars node and rider fit. Loose shards of the
  source are left out everywhere, and a face is dark only where nearly all the texture under it is dark, so no light,
  unpainted shard shows along the hood's dark bands; the hull's normals stay smooth up to 60 degrees, so the collapse's
  small folds on the hood shade smooth. Launcher art made again with the new hull.
- jetski: `sw cam_az` and `sw cam_up` swing the held side look (`sw cam_side`) toward the stern and raise it;
  `tools/craft-shots.mjs` takes the craft's side, three-quarter rear and race-camera pictures at rest and at speed on
  GL and WebGPU through romdev (about 25 requests a backend).
- tests: jetski-craft-models checks the sit-down's stern: level rays along its back two thirds meet its own side, no
  loose pieces, nothing torn off aft of the transom or hanging under the keel. Control: the 0.56.0 hull (git 0fb19d3),
  open to 116 of 416 rays with 19 loose pieces.

## 0.56.0

- jetski: a new sit-down craft. The hull is a generated model (TRELLIS.2 from a reference image; provenance in the
  game's CREDITS) turned into the game's by `tools/make-craft.py`, a headless Blender script that makes the same file
  from the same source every time: its bottom levelled (the generator drew it bent, the stern up), 3.1 m long with its
  flat bottom where the old keel sat, the bars split off to steer, the stern's half-formed fittings left out, collapsed
  to about 16,000 triangles (the old hull was about 7,900) with its creases kept, in two materials, one primitive each.
  The bow is short and rounded. The light body takes each racer's colour through its texture, so the moulded detail
  and the black rails stay; the seat, rails and trim stay dark. The rider sits on the new seat with hands on the new
  bars (the rider node moves 0.16 m up and 0.38 m aft, the grips 0.35 m either side of the column), and the craft
  floats as before. The program table gains the textured hull's states.
- jetski: a rival the chase camera is inside is not drawn. Overtaking from behind, a computer rider can drive through
  the camera, and its hull, seat and rider filled the bottom of the picture and left it: on Red Reach that came to 4
  flashes a second with the new, larger hull (3 with the old), in the flash sweep's whole Red Reach race in three of
  four runs (the computer riders' line varies a little, so no stretch of it fails every time and it has no must-fail
  entry of its own). `sw cam_hide 0` draws it as before, and jetski's must-fail flash entries (the old behaviours)
  set it, as they ran before.
- tests: `jetski-podium` and `jetski-split` drive romdev in ranges: a podium is one request (its commands, reads and
  shot at looks on a fixed schedule), each stretch of pad input one sequence that reads its fields at its end; about 30
  and 45 requests a run where they made about 850 and 800, the same checks and controls, each printing `romdev calls`.
- jetski: the launcher art made again from the cart with the new craft: the cover, the five screenshots, and now the
  background and the icon too, by `tools/make-art.mjs` (new `background` and `icon` held shots, the race radio kept
  quiet in the screenshots so its subtitles do not cover them; the title screen shows the stand-up and is unchanged).
- tests: `jetski-craft-models` checks the sit-down's bow is short and rounded in plan (at least 0.15 m either side of
  the centre line 0.1 m behind its tip), with the raked, pointed bow it replaced (`tests/jetski-sit-beak.glb`) and the
  first, scooped one as controls.
- tests: the flash sweep's `jetski-race-canyon-wake` control (the old wake, `sw spray_soft 0`) checks 117 to 121 s into Red Reach,
  where the race with the new hull brings the old wake's flashes (6 a second at the bottom left); at 70 s it no longer did.

## 0.55.1

- Every game reads the controller only and names no keys: each wasmcart host (the play site, wasmcart-native, the
  libretro core, romdev) maps the keyboard to pad 0 with one common keymap, so the games no longer define their own.
  - Input maps: every `key:` binding is gone from the input.cfg and project.cwproj maps of arenafps, brawler,
    coopplatformer, crawler, fighter, hordeshooter, jetski, partypack, pirates and tuxracer, and from skyfighter's
    binding strings. Mouse and touch bindings stay.
  - Actions that had only keys: fighter's second keyboard player (k2_*, the arrows and comma, period, slash,
    semicolon) is gone, player 2 plays on their own pad; tuxracer's quit_race (Q) is gone, the pause menu's Quit race
    does it; skyfighter's roll_left / roll_right (Q / E) are gone, a roll is the aerobatic button held with the stick.
  - Raw keys: coopplatformer's join screen no longer reads Enter, Space and Esc to follow the seats, only the pads.
  - Prompts: skyfighter's controls page shows the pad line for everyone (no keyboard line with the rolls, no "PAD
    ONLY"). Each game draws its prompts as the pad when the engine sees the keyboard (a raw key a host passes outside
    its keymap) or the mouse in play, where an action with no binding on that device would draw nothing; the shell's
    menus keep the mouse, and a test's forced device stands.
  - READMEs, the controls tables and source comments describe the pad only and say the host maps the keyboard to pad 0.
- tests: `tests/no-game-keys.mjs` (CI, after the prompt check) fails on a `key:` binding in a game's input map or C
  binding string and on a key named in text a player reads; its control fixture `tests/no-game-keys/bad` must be
  reported line for line, and the previous release's games give 156 findings. fighter-keys became fighter-dpad-roll
  (the same roll, tap and crouch on the d-pad, now on romdev too; its control still fails); the text-size screens of
  tuxracer, pirates and partypack press pad buttons where they pressed keys (tuxracer's race-over quits through the
  pause menu).

## 0.55.0

- jetski: no strobing in normal play. Riding, the title's moving scene and the ramps failed the photosensitive flash
  rules (WCAG 2.3.1 and the Harding limits) in ordinary races; each cause is fixed in the game, the water left as real as
  it was:
  - Spray swells and fades. Each spray system (the rooster tail, its mist, the side sheets, the carve) stays emitting
    while a craft can throw water and shows through its tint's alpha, eased up in about a tenth of a second and down in a
    quarter. Switched straight from the hull's contact, a hull skipping over chop turned them on and off several times a
    second, and every switch on restarted the system and killed the drops in the air: 4 to 6 flashes a second at the
    bottom left. The side sheets fade from 4 m off the lens instead of 2.2, and the other riders' mist is finer (two and
    a half times the puffs at under half the opacity each), so no single big puff comes and goes by the lens or against
    a canyon wall. The wake's foam, collar and waterline skirt ease with the hull's contact too; the wake's small dents
    ride smooth tracks (a stepped hash walked one along the trough every 7 ticks, a regular 8.5 Hz flicker), and the foam
    fanning off each side is half as white, so the wake's edges no longer flicker past the bottom corners at race speed;
    the wakes' foam is a little thinner (a rider's own 0.8, the other riders' 0.4), so a pack's wakes streaming under the
    camera at race speed do not flash.
  - The title's camera keeps out of the way: it rides higher, on the swell but not the chop (the water under it averaged
    over 3 m and eased over a second, its aim eased the same way), and each shot is picked clear of ramps and buoys a
    second and a half ahead (the other flank, behind, or high behind), changed at most every 2.5 s, rising over a
    ramp's top meanwhile. It drove through a ramp's piles and under its deck and swept buoys across the picture.
  - Up a ramp the chase camera stands well over the deck from before the foot, eased in, and its rise and aim ease in
    with the craft's height instead of switching at 2 m; beside a ramp it keeps 5 m out from the side and a metre
    higher, so the girder, stiffeners and piles go by below the line of sight instead of at arm's length. No shake.
  - The ramp decks' paint is softer: two dull ochre chevrons 11 m apart and the lip's stripes in a dirty cream and rust
    orange of nearly the same lightness, a shade over the steel or timber (tools/make-effects.mjs; the old amber
    chevrons every 7 m and cream lip went by under the camera four or five times a second).
  - The red side's buoys are an orange red under the saturated-red share: pure red, a buoy's reflection broken up by a
    storm's chop was five red flashes a second as a rider passed it.
  - Red Reach's walls are a shade toward ochre (the land's tint there): as made, most of a sunlit wall was saturated
    red, and spray drifting over it from a rider alongside was six red flashes a second.
  - Debug switches for the controls: sw spray_soft, attract_calm, ramp_cam, deck_soft, buoy_soft, rock_soft (0: the
    old behaviour); debug field cam.ramp_push.
- tests: the flash sweep covers jetski's normal play: whole races on Crater Atoll, Red Reach, Iron Quay and Gale Bank's
  storm, a stunt run up a ramp with tricks, and the title in championship, time trial, stunt and free roam, each on GL
  and WebGPU, with must-fail controls for the spray, the wake, Red Reach's rock, the deck paint, the ramp-side and
  ramp-climb cameras, the title camera and the buoy colour (the deck paint's on WebGPU only: on GL the deck shows the
  same paint whichever is set). Waiting on the engine and marked as known failures: Gale Bank's race, jetski-storm and
  jetski-wx-event (Water3D's planar reflection on the storm's steep swell shows dark patches that come and go from one
  frame to the next; with the reflection off the same frames pass), and jetski-wx-calm on GL (on calm water the
  planar reflection shows ghost streaks that flicker; with it off the frames pass). The sweep also gains the moving
  title screens of coopplatformer, pirates and partypack and a run down tuxracer's Bunny Hill; the other games' titles
  stand still. AGENTS.md says what normal play the sweep must cover and what in ordinary motion strobes.
  tests/jetski-camera.mjs: the thick spray must make 1.1x the thin spray's bright white under the camera, not
  1.5x (1.17x on GL, 1.23x to 1.28x on WebGPU now), since the side sheets fade out nearer the lens.

## 0.54.0

- deps: cartwheel-engine v0.92.0: the debug channel's `screen` command says where nodes are on the picture (a 3D node's
  meshes as a box through its view's camera, a control's rectangle, a 2D node's point) in drawable and canvas pixels, per
  view in split screen, and `screen watch` boxes up to 16 nodes at the end of every frame into the debug field
  screen.box, for overlays that follow things in a recording. Nothing else in the engine changed: the program tables are
  unchanged (the build's table check passes).
- tests: checks run for this engine move. Every game builds and passes its cart smoke, art, version and prompt checks, and
  its cart has no missing program state on GL or WebGPU through romdev. In jetski the player's craft (node Craft0) is
  boxed by `screen watch` at four points of a race on GL and WebGPU: the box holds every pixel that hiding the craft
  changes, which fill 35 to 40% of it; a buoy's box and the craft's own box moved aside hold under 8% of them.

## 0.53.0

- deps: cartwheel-engine v0.91.0: at High the meshes that cross the water (a craft, a rider's legs, a buoy, a post) are drawn
  into the refraction at the view's own size while the seabed stays at half, so a hull's stern and a rider's legs keep their
  outline under the line instead of stepping and striping. On by default (Water3D refraction_sharp); in jetski it costs
  0.49 ms (WebGPU) and 0.58 ms (GL) of the reference GPU at High in a night harbour race. Every water game's program tables
  drawn again (arenafps, coopplatformer, jetski, partypack, pirates, skyfighter).

## 0.52.0

- deps: cartwheel-engine v0.90.0: Water3D can take what shows through its surface from a copy of the scene at the
  view's own size (refraction_mode SCREEN), so a hull's outline under the line follows the hull instead of stepping. No
  game sets it: in jetski it costs about 4.4 ms of the reference GPU at High (the seabed under most of the picture is then
  shaded at the full size), more than the frame has. The water draws as before, so no program table changes.

## 0.51.0

- deps: cartwheel-engine v0.89.0 (from v0.87.0, so v0.88.0 too: a GL skinned crowd's main-thread millisecond back, GL
  particles without transform feedback): collars, a ring of bubbles on the water beside what stands in it; the reflection meets
  what stands in the water on a swell (and no longer goes black from a trough); foam floats over a hull riding low instead
  of leaving a dark slab; at Ultra the water's refraction is the whole view. Every water game's program tables drawn again
  (arenafps, coopplatformer, jetski, partypack, pirates, skyfighter).
- jetski: collars where the ramp legs and the buoys stand in the water and along a moving hull (none at rest, where the
  hull shows through the water at its side), kept on the player's craft.
- tests: jetski-water's night check measures the light's share on the same course and water (the night as it ships
  against the same night with the light ignored), for both craft; day is another course with other water.

## 0.50.0

- jetski: where the water meets the racers. Every craft and rider wears the engine's waterline part: under a high-water
  mark that rises with the water and falls back, the suit and vest darken (matte: cloth never shines), skin and gelcoat
  take a wet gloss with beaded drops, a thin line of sky light sits on the contact, and the part under the surface carries
  the caustics the water's floor shows. Spray soaks the rider through the part now (it still dries over 9 s).
- jetski: the sit-down floats on its own model. Its footwells ran under the water at speed and the rider's boots in it at
  rest; on the plane the water now runs along the chines, and at rest it settles with dry footwells (the deep-water feel
  is kept, a little deeper at rest).
- jetski: white water along the players' hulls at speed only: a thin skirt of foam that hugs the hull on the plane and
  is gone at rest or a crawl, so the hull and legs read through the clear water at the line.
- Tests: jetski-hull-wet (GL and WebGPU: the hull at rest from its side with and without the part, held still; the
  contact band at rest at most 3 % white water, control sw skirt 2; the skirt alive at speed, control sw skirt 0),
  jetski-draft (the water on the sit-down's model at rest and at speed; control sw sit_lift 0), jetski-feature-perf
  --case waterline (the part and skirt under 0.6 ms on the reference GPU, split screen under 16.7 ms). The perf
  baselines run from 750 m on Crater Atoll (900 m started the craft in the stilts of its set) and check the run was
  clean. sw drop counts its height from the point the hull floats on; jetski-camera compares the spray alone (the skirt
  off in both runs). sw cam_side for a held side look at the hull.

## 0.49.0

- Engine v0.87.0: where things go into the water, the line is the water's, not a cut. A rider's legs and a craft's hull
  carry on under the surface in their own colour and fade with the water over them, on a crest as in a trough; foam
  and lace stand back over them at the line; at dusk Iron Quay still shows a leg going in. Every game with water
  (jetski, arenafps, coopplatformer, partypack, pirates, skyfighter) has its program tables drawn again for it.
- jetski: each course's water sets how far you see into it (see_through): Crater Atoll's clear lagoon 0.5 m, Cold
  Sound 0.15, Gale Bank 0.1, Red Reach's river 0.08, Iron Quay's harbour 0.07.
- Tests: jetski-waterline (the craft and rider at rest on a swell, four held moments on Crater Atoll and Iron Quay,
  GL and WebGPU: 2 cm under the line at least 0.6 and 0.25 of them shows, from pictures with the water and the craft
  each hidden; control: the engine's water before v0.87.0, which cuts them off); switches sw water_hide, sw craft_hide.
- Tests: skyfighter-quality's control takes out both table entries that cover Low's building draw (on this engine the
  shadowed-sun entry covers it as well), so it fails as it must again; the quality sweep's control can take out a list.

## 0.48.1

- Arena: a rocket burst a few metres off in a room no longer flickers. Fired into a wall 2 to 3 m away, each blast lit
  and darkened the view more than once (the launch light carried out from the barrel lit the gun and then left it, the
  rocket trail's first puffs laid a grey veil over the view, the orange flash light reddened the wall as it faded, and
  the damage tint sagged and swelled again between rockets): 4 flashes and 5 red flashes a second with the launcher
  held down. Now a blast near a player's eye is one long, gentle swell: its flash light is lower and warm white, rises
  over 0.3 s and dies by 1.2 s, smoke and the rocket trail thin out as they reach the lens, a rocket's launch light
  starts where it settles, and the damage tint holds 0.9 s after each hit (was 0.6). Blasts from 12 m out look as
  before. 3 flashes a second, 2 red, on GL and WebGPU.
- Tests: the flash sweep's arenafps-pointblank (the autopilot's new pointblank command: one player 2.5 m from a
  Foundry wall holding the rocket launcher's trigger) with its control arenafps-pointblank-control (sw tune blastfix 0,
  the old behaviour, which must fail); the gate arenafps-pointblank pins that run.

## 0.48.0

- jetski: the computer riders ride on their own ratings and in deep water. Each rival's pump, top speed, trick speed
  and (at a little over half the weight) turn come from its rider's bars, and off the plane it settles into the water
  as the player's craft does. A rival working hard round keeps its hull up until it straightens; one caught against
  the tanker's hull or before its bow drives straight out to the side, and one heading round its stern aims inside the
  wake's arms, not on the crest; a rival crawling along the wake's crest is no longer thrown up tick after tick. The
  races' stuck count leaves out a rider thrown off and climbing back on, and says where the longest stop was. Away
  from the player the pack's pull evens out a rival's top speed rating, so the field stays a race; the scripted
  meetings of the collision gate ride on even ratings.
- jetski: fish you can see. The schools are larger and gold, their backs just in the surface (under it, at a racing
  camera's low angle, the sea's mirror hid them), and a feeding school flips now and then, leaving a ring and a
  fleck of white.
- Tests: jetski-rivals (every rival on its rider's ratings, a slow rival settled at least 0.3 m in; control sw
  ai_rated 0), jetski-fish-see (a school 12 m ahead from the race camera on the atoll, the fjord and the port, GL and
  WebGPU: at least 3000 changed pixels and 1.4 times the old school; control sw fish_old 1); jetski-races takes
  --courses; jetski-landing-fair pools a second race on a course with under five landings (the river).

## 0.47.0

- jetski: every course has its own set built up to the line. Crater Atoll: thatched overwater huts on stilts along the
  lagoon, their verandas to the course, and a timber jetty by the line home. Cold Sound: red boathouses on stilts with
  their doors to the water, and fish drying racks in the shallows. Red Reach: an old timber trestle across the river,
  16 m over the line where no ramp sends a rider up under it. Iron Quay and Gale Bank keep their port and open-sea sets.
  Everything stands on legs into the bed and is solid; the ramps and marks are where they were. Tests: jetski-placed
  checks each legged set reaches the bed (control: lifted 45 m) and the trestle's span rests on its bents' caps.

## 0.46.0

- jetski: jumps that read from far down the course. Every ramp carries two masts on its side girders at the lip,
  outboard of the deck, each with a chequered board facing the way in, a yellow band and an amber lamp on top; the deck's
  chevrons are amber and worn less. The ramps belong to their places: timber slipway decks on Crater Atoll, Cold Sound
  and Red Reach, painted steel in the port and on the open sea. Tests: jetski-ramp-read (a held camera on the course
  100 m and 150 m before a ramp, GL and WebGPU on every course: the ramp at least 500 changed pixels against the ramps
  hidden, the marks at least 50 more; the control is the old ramp, sw ramp_marks 0); debug switches sw ramp_marks,
  ramp_skin, ramps_hide, freeze and hud; ramp_where reports the ramp's place along the course.

## 0.45.2

- Engine v0.85.0 (from v0.83.1).
- Arena: the soldiers' animation trees run in the engine's fixed phase with an update divisor for their level of
  detail (in a battle every tick within 8 m, down to every 16th past 60 m; in the other modes every tick within 14 m),
  instead of being stepped by hand from the game's own tick, so the aim and foot placement solve once a tick instead
  of twice. A body nobody sees, ragdolled or lying still hardly runs its tree. A 32-fighter Battle's simulation
  measured 3.37 ms a tick against 3.52 (the aim and foot solves 0.20 ms against 0.32), with the same game state.

## 0.45.1

- Arena, Courtyard: bots can get onto the plinth in the middle of the plaza (the rocket's). It stands higher than a
  step, so the navmesh left its top an island and a bot sent for the rocket stopped at the foot of it and turned on
  the spot; now four jump links lead up from its sides and back down.
- Arena, autopilot: the seats' stand-ins keep their view steadier, so the flash sweep's arenafps-battle passes
  (3 flashes a second, the bound; it was a known failure at 5). A stand-in keeps its face off the walls (a wall within
  1.5 m of the eye pushes it away), pushes the look stick no more than 0.8 of the way (2.2 rad/s, short of the held
  edge's boost), keeps looking where it was when the only path point left is at its feet, and keeps its eyes on an
  enemy that went out of sight for three quarters of a second before looking down its path again. The gates
  arenafps-match, arenafps-coop and arenafps-tdm are pinned again.

## 0.45.0

- jetski: two players on one screen. The title menu's Players row (a championship) sets 2: the screen splits side by
  side, each player chased by their own camera with their own HUD (place, lap, standings, the next mark, the minimap,
  stamps and words), the second on the second pad, which also pauses. A second pad that is let go for 6 s in a race is
  ridden by the computer (its view says so) until it presses again, and the race closes at most 30 s after the first
  player is over the line, so an idle seat never holds the race up. Rumble goes to the pad whose rider it was. With two
  players the race radio and the lens drops are off, and the ripples on the water follow the two together while they
  are close, otherwise the one ahead. Tests: jetski-split (the pads alone from power-on, both riding, the idle seat
  taken over and taken back, a pause from the second pad, the race closing to the podium and results; controls sw
  p2_idle_cpu 0 and one player), jetski-feature-perf --case split.

## 0.44.0

- jetski: the podium. Every championship race ends on a judges' pier beside the finish: the first three park on its
  three tiers (first in the middle and highest, second on the left, third on the right) with their arms up, their
  places and names over them, while the camera swings slowly round the front. The pier stands on piles in the bed,
  its deck over the highest water the next 40 s bring. Accept (or back) goes on to the results, the podium behind
  them. Tests: jetski-podium checks it on every course on GL and WebGPU, including the grounding as drawn (each hull
  within 3 cm of its tier, piles in the bed, the deck dry, the camera over open water); sw podium_lift 0.4 must fail
  it. jetski-menu goes through the podium.

## 0.43.5

- Tests: arenafps-battle-newcomer. A scripted newcomer (late reactions, wide aim) plays Battle on Farmlands by the
  screen's cues alone: it walks where the objective marker points, presses the call it offers and fights what it
  sees. On Easy its side must win at least 14 of 20 short battles (17 measured); on normal with both sides' bots even
  it must win at least twice as often with the cues as without (10 against 2). The control, cues off (no marker, call
  prompt, post colours, pools or damage bar), must win at most 5 of 20. The legs can run on separate machines.
- Arena, Battle: with the cues off (sw cues 0) the posts show no side colours and the HUD no pools or posts.

## 0.43.4

- Arena, Battle: the call. The marker on the post to take or defend offers it (Back on a pad, C on a keyboard): your
  squad and the next one go to that post for 30 s, a call across the screen names it and the marker counts the
  squads in. Your own squad already follows you.

## 0.43.3

- Arena, Battle: one player's battle runs at its full 16 soldiers a side with the simulation's CPU time about
  halved (8 ms to under 4 ms a tick on the test machine). With more than 16 fighters on the field a soldier's
  animation updates less often the farther it is from every player (every tick under 8 m, down to every 16th past
  60 m), and its aim and feet are set only when it updates; bots look for targets nearest first and check their line
  of sight every third tick; muzzle lights fade out 35 to 45 m from every player. The other modes are unchanged.
- Arena, Battle: your side's bots fight a little better than the setup's bot level (a third of the way to the next
  level up), so on normal a newcomer's side wins most battles; the level sets the enemy army.

## 0.43.2

- Arena: the first-person gun kicks on an envelope that swells while the shots keep coming and eases back, instead of
  snapping back and forth with every shot (the pulse rifle swept the dark gun across a bright floor 7 times a second).

## 0.43.1

- Arena, Battle: each side has a commander that sends its squads of four to the posts worth taking or defending
  (one of its own with an enemy in it first, then neutral ones, then the enemy's), two squads to the first; squad
  members follow their leader in a loose wedge until it nears the post, so the army moves in groups across Farmlands
  instead of every bot running to the nearest post. With every post held, squads hold them and every third presses
  on the enemy's home. Nobody respawns at a capture post with an enemy within 20 m. Bots over 60 m from every player
  think a third as often, and the pacing measures no longer cast their rays in a battle. On Farmlands soldiers come
  back at the level's own spawn points round a post.
- Arena: the README describes Battle (the pool, the last stand, taking over, posts, bleed, reveal, live counts,
  squads) and lists Farmlands; the launcher description names both.

## 0.43.0

- Arena: a new mode, Battle (working name). Your side against a bot army, up to 16 soldiers a side on the field
  with one player (12 with two, 8 with three or four; fewer on Low and Very Low graphics), each side with a pool of
  reinforcements (200 by default; 100, 150 or 300 on the setup panel). The pool counts the respawns left: a point
  goes when a soldier comes back onto the field, not when one dies. At 0 nobody of that side respawns, the soldiers
  still standing fight on in a last stand, and the side loses only when its last soldier is down. Three command
  posts on each of the older arenas (a home post a side and one in the middle), five on Farmlands: stand in a ring to take it, respawn at a post your
  side holds, and a side bleeds a point every 3 s while the other holds more than half the posts. A player downed
  with no reinforcements left takes over the nearest teammate bot, the view moving to it over 0.8 s with no cut; the
  shoulders pick another. The last few of a side in its last stand are shown to the other side every 10 s. The HUD
  shows both sides' reinforcements and soldiers alive, the posts, and a marker on the post to take, hold or defend.
- Arena: up to 64 fighters (was 16); the other modes keep their old counts.
- Tests: arenafps-laststand and arenafps-takeover, each with a control that must fail.
- Arena shooter: Farmlands, a map for the Battle mode. Open country about 240 m across: five command posts 60 to 90 m
  apart (each a gravel pad with a painted capture ring and a flag pole, low walls round it, a ruined farm building
  behind), dirt lanes between them with concrete walls, barriers, crates and barrels for cover every 11 to 15 m, low
  hills between the lanes to break the long sight lines, and a stone field wall round the edge with the country rising
  behind it. The ground is the level's own mesh (grass, dirt and gravel, written by tools/make-levels.mjs), so the
  bots' navigation mesh, the collision and the picture are the same triangles. The posts (place, ring radius, home
  side) are `post` lines in levels/battle.lvl for the mode to read.
- Tools: arenafps battle-check (games/arenafps/tools/battle-check.mjs): nothing on Farmlands floats (control: the
  first prop lifted 0.5 m must be caught), every command post reaches every other over the game's own navigation mesh
  (arenafps_navcheck; control: one post walled in must cut its four pairs), and the lanes' flow report; battle-shots
  takes eye-height pictures of the map on GL and WebGPU.
- Arena shooter: the background battle fights on Farmlands too, on the grassy slopes past its field wall (four zones,
  west, north and south, standing on the same ground the map draws). The slopes there rise a little higher, so the
  figures show over the wall from the lanes. battle-check now also checks that ground (2,070 samples, no gap to the
  collision ground; control: the answer lifted 0.3 m must be caught), and battle-shots takes `--env` and `--tag` for
  before and after pictures.
- Arena shooter, for the Battle mode:
  - A cheaper far soldier: past 15 m a body draws the model's quarter mesh (about 2,500 triangles), past 50 m its
    eighth. Near by the picture is the same as before.
  - A background battle out of reach (src/crowd.c), behind a switch the Battle mode turns on, off everywhere else. Two
    lines of soldiers fight past the walls: on the courtyard's valley slopes (the other arenas get the far blasts and the sound). They
    run up, stand to fire, fall and come back. Muzzle flashes and tracers cross between the lines, with a blast far
    off now and then. Every flash swells and fades. A low rumble of the fight plays under it all. The figures are
    still poses baked once from the soldier's coarsest mesh, drawn instanced, so the whole battle is about 14 draws.
- Tests: arenafps-battle (native, GL and WebGPU: the soldier 5 m off matches the build before, and its control, the
  far mesh at 5 m, must differ; the background battle from a player's eye looking out at each zone, off and on) and
  arenafps-battle-cost (what the battle costs at one view on High, off against on, in 890M units on a pool lane).
- Jet ski: when the computer drives your seat (the autopilot used by the race checks, `sw autosteer 1`, the attract
  loop) it rides as it always did: your rider's ratings, deep water, the slipstream's pull and the over-rev bog of a
  throttle held from the first beat are for a player at the pad. With them, the autopilot bogged at every start and
  the rivals around it raced differently (on Gale Bank they missed 8 marks in a race, one more than the race check
  allows).


## 0.42.0

- Jet ski, a pass over the whole race:
  - The start: a rev gauge under the count. Green at the light is a rocket start. Held from the first beat it runs
    into the red, and the pump bogs for a moment at the light.
  - The race's big moments are stamped across the picture: a lap, the last lap, a turbo, a trick, a combo, ten clean
    marks in a row. Each stamp swells in and fades, one at a time, and the music steps back under it. Over the line
    the top three throw their arms up and the rest drop their shoulders.
  - The standings run down the left: every rider in order, in their colours, with the gap to you. A rider who
    changes place glows once.
  - A championship race lines up by the last race's finish, and the grid says where you start.
  - Six riders: Cruz, Marlin, Kestrel, Tide, Juno and Reef. Each has their own colours, build and ratings
    (acceleration, top speed, handling, tricks, weight) that change the ride. Pick one on the menu's Rider row. The
    ratings, deep water and the slipstream are the player's: the computer riders race as they did, so the pack stays
    a race.
  - The race radio: the crew chief of your rider speaks only on news (big waves coming, the last lap, a rival closing,
    the lead, the day's short way open), and the other riders call out a pass. The voices are Kokoro-82M, baked ahead
    of time with the engine's speech tool. Every line also shows as a subtitle. Audio: Race radio sets the volume,
    and 0 is off.
  - Steering assist (menu): the computer steers the racing line while the stick is let go.
  - The stick steers from a small dead zone and squares what is past it, so a nudge stays small.
  - Your craft settles into the water off the plane and rises onto it at speed. The first nose-down landing that costs
    you speed says how to save the next one.
  - The chase camera sits lower and closer at speed, and eases back to hold a long flight.
  - The spray is thicker and whiter. Rain and the spray of a hard landing bead on the camera's lens and run off.
  - Schools of fish swim just under the clear water beside the line; a craft coming close scatters them and half the
    school leaps clear, one after another, each with a ring where it breaks the surface. Gulls on the beaches near the
    line (or afloat where there is none) lift off as the racers go by, wheel overhead and settle again. None of it
    touches the race (`sw life 0` takes it away).
  - Close shaves past a mark and ten clean marks in a row pay into the turbo. 1.7 s in a rival's slipstream gives
    3 % more top speed.
  - In stunt mode a gold ring hangs over each ramp's jump, and the same trick again pays less. Bronze, silver and gold
    medals at 10000, 25000 and 45000 points on every course.
  - Fixed: two riders over the line within a second of each other could be put in the wrong order. Their finish
    times were compared at float precision near ten million.
- Tests: jetski-moments, jetski-camera (through romdev, GL and WebGPU), jetski-steer, jetski-deep, jetski-cast,
  jetski-trick-value, jetski-rings, jetski-radio and jetski-life. Each has a control that must fail. jetski-finish,
  jetski-handling, jetski-menu and jetski-newcomer (--assist) cover the start, the verbs, the landing tip, the Rider, Steering assist
  and Race radio rows, and the grid by result.
- Tests: jetski-water measures the water from the old chase camera (sw cam_old 1), as its bounds were set, and
  jetski-camera the new one; jetski-water-ramp leaves the standings column out of its foam count; jetski-minimap turns the lens drops
  and the thick spray off, so only the map differs between its two pictures; jetski-weather's stunt check turns the
  rings off, so its no-tricks control scores nothing.

## 0.41.0

- Engine v0.83.1 (from v0.78.2). What it changes in these games:
  - Every program table regenerated with the new SDK comes out the same as before (no shader extension changed), the
    build checks each table's stamp, and the cart survey of every game finds no state a table lacks.
  - The input hash covers eight players now (`CW_INPUT_MAX_PLAYERS` is 8), so every game's `input.hash` differs from
    v0.78's for the same input. No gate here stores one; each game's replay gate still plays the same match to the
    same game state on every host.
  - The engine's new modules (game-tree search, story, speech, cinematic director, 3D picking, hex grids, cursors)
    and the join screen's CPU and hot seats are there for games to use; no game here turns them on yet.
- Arena: a rocket blast's flames start upright (the particles' start angle within 15 degrees of upright, engine v0.70.1), so the fire rises in tongues instead of a ball of flame tilted every way. The jump pads' lift sparks rise from the pad's face: the emitter's box was set under a name no particle node has, so they rose from a 2 m cube round the pad.
- Tests: arenafps-fx (the cart through romdev, GL and WebGPU: every blast's fire starts upright while its smoke keeps any angle, every pad's sparks come from a flat box, and frames of a match for a look; control: a build from before the change fails both).
- Arena: the soldiers move on captured motion. A 65 bone humanoid skeleton under the same kit (helmet, plates, pack,
  rifle), one mesh and one material, animated from Quaternius' Universal Animation Library 1 and 2 (CC0, named in
  CREDITS): eight directions of walk and sprint (the strafes, backs and diagonals made from the library's motion),
  jump and landing, hits from the front, back, sides and to the head, a left handed grenade throw and the fall, with
  the arms solved onto a shouldered rifle for the hold, the recoil, the reload (on a weapon change) and the rifle jab.
  An animation tree blends the locomotion at the clips' own ground speeds, layers the arms over the legs so a soldier
  runs and shoots at once, turns the spine, chest and head onto the aim line, places the feet on stairs and ramps,
  and drops the dead as ragdolls. Animation detail falls with distance (update rate, foot placement, aim, fingers,
  shadows and mesh LODs), for crowds.
- Tests: arenafps-motion (bots and a pad stand-in through romdev, GL and WebGPU: planted feet do not skate at the
  clips' ground speed, the strafe and back clips play when strafing and backing, the rifle's bore lies on the shot
  direction, planted ankles keep to uneven ground; control: the build before, which fails every check),
  arenafps-anim-frames (play-camera frame sequences: spectator, chase, first person, four-player split screen) and
  arenafps-anim-cost (the cost per soldier at 1, 8 and 32 soldiers and in split screen against the build before).
- Jet ski: the palms, pines and shrubs lean and sway in the weather's wind (the engine's foliage wind): a breath in a
  calm, a sway in a chop, a hard lean with gusts running through the grove in a storm (`sw sway 0` holds them still).
  It costs 0.12 to 0.18 ms of GPU a frame on Crater Atoll (a Radeon RX 7600, GL and WebGPU).
- Pirates: the palms and the undergrowth sway downwind, so the sailing wind shows on the islands too, gusts running
  over a grove along it (`sw still_plants 1` holds them still). Each puff of cannon smoke, a damaged ship's smoke,
  shore dust and the volcano's ash starts within 18 degrees of upright (the engine's particle start angle), so the
  smoke flipbook, lit from above, no longer turns on its side or upside down.
- Tux racer: the card trees sway in the engine's GPU wind instead of a CPU pass that rewrote and re-sent every card's
  instance matrices each tick, about as far as before, with gusts crossing the slope on a windy course
  (`opt cardwind off` holds them still).
- tests/plants-wind.mjs: the plants move on the carts (GL and WebGPU through romdev), each game's plants held still
  as the control that must fail the same bar.

## 0.40.0

- Engine v0.78.2 (from v0.57.2). What it changes in these games:
  - Every program table is regenerated with its variant closure: each surveyed material in every environment
    surveyed for its kind (fog, received shadows, the scene's environment map, the lighting parts each preset uses) at
    the most lights seen, so a preset switched in play or a level with other fog draws everything. The tables grew
    (Fighter 277 to 854 states, Brawler 116 to 387, Sky fighter 114 to 410, Tux racer 196 to 329), and each carries a
    stamp of the extension sources it was made from: the build stops on a stale one. The cart survey of every game
    (each preset from the start and each switch both ways, GL and WebGPU) finds no state a table lacks. Sky fighter's
    copy of the engine samples' table says `# closure: off`.
  - Height and volumetric fog now fall on transparent and additive materials at their own distance (glass, smoke,
    flames, decals in Arena, Brawler, Co-op platformer, Fighter's training stage, Sky fighter and Tux racer).
  - Jet ski's terrain takes each texel's own painted uv rotation, as it did before engine v0.71.0 (blending rotations
    across texels is now the terrain option `uv_blend`, off by default).
  - The join screen centres two or three seats.
  - A split screen drawn in one pass (Arena) draws each view's spot and omni shadows from that view's own casters.
- Fighter: hair and Mara's long coat move with the engine's spring bones (SpringBone3D). Ponytails, spiky hair and
  headband tails swing off the head, kept out of the skull, the neck and the back. The coat hangs on five bone chains
  from the hips that the engine moves as one garment open at the front (skirt mode): it swings and settles as she
  steps, lunges and stops, stays outside her thighs, shins and feet (it used to stretch with each thigh), and lies
  along her legs when she is knocked down. Bellies keep their own small wobble.
- Brawler: the same for long hair (Mika's ponytail no longer streams out flat behind her as she runs; it trails, sways
  and settles), the Matron's and the Knifer's long coats (skirt mode) and the Ringmaster's and the Creep's coat tails
  (kept outside the legs). A body knocked flat has its coat lie along its legs, and no panel swings more than 63
  degrees off its hang, so a body turning as it gets up keeps its coat over its hips.
- AGENTS.md says how to regenerate the program tables on a pin move (the SDK's tools/programs.mjs, a few tables at a
  time).
- Sky fighter: its own tree shading part (crown sway, flutter, leaf gaps, back light) is now named `forest`
  (`shaders/forest.mjs`), so it no longer shares a name with the engine's built-in `foliage` part (cartwheel-engine
  v0.71.0 and later). The picture is unchanged: Country Fair 300 frames into the sortie is the same to the pixel on GL
  and on WebGPU before and after.
- Sky fighter: the tree crowns sway in the engine's foliage wind (cartwheel/foliage.h) instead of the game's own: each
  crown leans with the square of its height, in gusts that travel over the forest as fronts 70 m apart, and its shadow
  moves with it. The crowns' leaf gaps, darker interior and back light stay the game's own part. The debug field
  `forest.wind_scale` scales the wind (0 stills it).
- Horde: the pause menu has Restart run (the run from floor 1, wave 1, with the same players). The flames of a burning
  barrel stand upright as they rise (each flame starts upright on screen and leans only a little), where they were
  turned every which way and read as round blobs.
- Party pack: the pause menu of a mini-game has the game's own rows: Play it again and Pick another game in Free Play,
  Leave the tournament (back to the hub) in a tournament. `tests/pause-items.mjs` takes each by the pad on the cart, on
  GL and WebGPU, with a control that must fail.

## 0.39.0

- Engine v0.57.2 (from v0.53.4). What it changes in these games:
  - Arena: split screen draws every view in one pass. Each player's gun is on a layer only that player's camera
    draws, and each body says which views draw it (not its own player's view, not a view whose camera it is right up
    against), so the frame no longer goes back to drawing each view on its own. The picture is the one the old per-view
    drawing gave (`sw view_hook 1` still brings that back for comparison). Wall time a frame on a host that waits for
    each frame (a Radeon 890M, High, the Terraces arena, the median of five interleaved rounds):

    | backend | players | each view on its own | one pass | change |
    |---|---|---|---|---|
    | GL | 2 | 19.03 ms | 18.07 ms | -5.0% |
    | GL | 4 | 20.65 ms | 19.72 ms | -4.5% |
    | WebGPU | 2 | 21.11 ms | 19.93 ms | -5.6% |
    | WebGPU | 4 | 22.20 ms | 21.95 ms | -1.1% |

  - Sky fighter: its program tables are regenerated, as the engine's water surface now reads the view's rectangle
    (the other games with water had theirs regenerated already).
  - Native builds hold the GPU at most two frames behind the game, as a swap chain does.
- Checks: every game and its self-playing carts build as release carts; the program survey for every game, native
  (every preset and the preset switches, on GL and WebGPU) and on its cart (GL and WebGPU): no missing states; every
  table with a water surface regenerated (Arena, Pirates, Co-op platformer, Party pack, Jet ski, Sky fighter and its
  sample table); tests/arenafps-onepass.mjs on GL and WebGPU at two and four players on all three arenas: one pass on
  every sampled frame (23 of 23 a run), the same match as the per-view run (game.hash) and within 0.3% of its
  picture at frames 900 and 1500 (worst 0.026%; Terraces at two players 0.0013% and 0.0009% on GL, 0.0006% and
  0.0007% on WebGPU), its control (each body's mask a view over) failing at 49% to 62%;
  tests/arenafps-onepass-timing.mjs --detail (the table above); the flash sweep for every Arena entry, Sky fighter's
  sortie, the Jet ski race and the Pirates race on GL and WebGPU (none strobes, each strobe control and the Arena
  co-op control failing); the smoke, art, version and prompt checks for every game; through romdev on the 890M, a
  four-player match joined and played on four pads and a two-player Terraces match, looked at in native-scale crops
  (each view shows only its own gun and no body of its own player, the water reflects each view's own scene).

## 0.38.0

- Arena: the setup screen's aim assist and rumble choices are kept between sessions (they were for the session only).
  Test arenafps-save: one run turns both off on the pad, the next run on its save reads them back; its control, a
  fresh save, reads the defaults.
- Sky fighter: every mission keeps its best rank, S, A, B or C by the airframe left at the end. The results panel
  says the rank earned (and the best, when it is better) and the mission tiles show it beside CLEARED. The ranks live
  in a slot of their own after the preferences, so the preferences keep their bytes and older saves load as they
  were. Test skyfighter-ranks (native, on a save file of its own): clears with 40, 95 and 10 airframe rank B, S and
  C, the best stays S, a restart reads it back; its control, a fresh save, reads none.
- Brawler: a held weapon or the guard's baton rides the right hand through the engine's bone attachment, placed
  after the animation and again just before each frame is drawn, so it is in the fist the same frame the hand
  moves. The hold test reads the prop where the attachment puts it: 0 mm from the fist and 132 degrees over the
  swings, as before; its control (the old upright prop) still fails.
- Fighter, Brawler, Tux racer: motion blur. A kick, a thrown body or the snow streaming past blurs along its own
  motion. It is off on Very Low and Low and while reduced motion is on. Fighter's shutter is 0.3: at 0.5 a flurry of
  heavy blows smeared the hit sparks over enough of the screen for a fourth flash in a second.
- Co-op platformer: a version 4 or 5 save is carried forward by the game shell's migrate hook instead of by
  rewriting the shell's save header; the save test and its control pass as before.
- Tux racer keeps TAA off: under the engine's TAA with object motion Tux's edges still change more from frame to
  frame than under the anti-aliasing setting (10.0 against 6.5 levels a frame over 30 frames of a run).
- Checks: the save tests above with their controls; brawler-hold and fighter-auto (native and romdev, each control
  failing); the flash sweep for every Fighter, Brawler and Tux racer entry on GL and WebGPU (16 runs, none strobes,
  each strobe control failing); the program survey for Fighter, Brawler, Tux racer, Arena, Sky fighter and Co-op
  platformer, native and on the cart (no missing states); the smoke, art, version and prompt checks for every game.

## 0.37.0

- Engine v0.53.4 (from v0.50.4). What it changes in these games:
  - Arena: the reflection probe and the light probe grid are lit by their own capture's light data under the
    clustered lamps, so the probe-lit rooms look the same on GL and WebGPU (a Courtyard corridor at High: mean
    difference between the backends 0.04 levels over the frame and 0.10 in the corridor, 0.28 and 0.26 before).
  - Sky fighter: TAA follows each moving mesh's own motion, so the jet's edges no longer smear when it banks (the
    chase view's jet in a turn is sharper: mean edge strength 3.04 against 2.91; GL and WebGPU the same picture).
  - Tux racer: the program survey added three program states for the instanced snow terrain on Low and Very Low (two
    shadow depth draws and one lit draw), so those draws are built ahead with the rest; a Very Low run looks as it did.
  - Party pack: repeated props' shadows are cast in one instanced draw (one program state added by the survey).
  - Every game on the game shell: a game save that changes size keeps the bytes both sizes have, and a changed save
    version keeps the settings.
- Checks that ran for this pin move: every game and its self-playing cart builds as a release cart; the program
  survey for every game, native (every preset and the preset switches) and on its cart, on GL and WebGPU (run on
  engine v0.53.2, whose engine source v0.53.4 shares; new states only in Tux racer and Party pack); the smoke, art,
  version and prompt checks; through romdev on a hardware GPU, the probe-lit Arena corridor, Sky fighter's jet
  banking under TAA and Tux on Very Low, each on GL and WebGPU against the 0.36.1 release carts, and a Fighter bout
  and a Brawler street on GL and WebGPU, looked at in native-scale crops.

## 0.36.1

0.36.0 published no release (its CI smoke test failed); this release carries it.

- CI smoke test: a game still on its loading screen at 60 frames gets one run of 300. Since engine v0.49 the shader
  warm-up shows as a progress bar over several frames, and on the software GPU CI uses Fighter was still at 70% at
  frame 60. A game that stays blank fails as before.

## 0.36.0

- On a phone or tablet the wasmcart host now draws the on-screen pad, from each cart's manifest `controls`: the build
  works it out from the game's bindings (its input.cfg or project), and Sky fighter, which binds in code, lists its
  own. Co-op platformer no longer draws touch controls of its own in a cart; the host's pad replaces them.
- Engine v0.50.4 (from v0.47.1): overlays and HUDs draw at the output's full size over a scaled scene, levels load
  under the loading screen, the host draws every on-screen control, three.c 0.187.8 (distant ground no longer shows
  holes on Metal), and an explosion's scorch sheet loads when the game names it. Every game builds and passes the
  smoke, art, version and prompt checks; through romdev a finger in Co-op platformer reaches the game with no engine
  controls drawn, and Jet ski's HUD stays crisp at Resolution 50%.

## 0.35.2

- Jet ski: new store art (the cover and five screenshots) showing the solid craft; the old art showed the hollow hulls 0.35.1 fixed. The art is now made by a script from the self-playing cart (games/jetski/tools/make-art.mjs), so it can be made again whenever the game changes.

## 0.35.1

0.35.0 published no release (its CI smoke test failed); this release carries it.

- Jet ski: neither craft looks hollow any more. The hull's side panels faced into the hull on both sides, so from beside or three-quarters on the near side was not drawn and the far side's inside showed through; the stand-up's tubes, ride plate, instrument pod and number-plate block had the same fault, and a cowl and a 2 cm slit under the stand-up's rail were open. Every panel now faces out (the models are regenerated from their scripts). Test jetski-craft-faces: thousands of rays from round each craft must meet an outward face (under 1% through seams); the old models fail it (18 to 32%).
- Crawler, Horde shooter: an explosion no longer looks for an image the game does not ship when it is set up, which logged an error (the CI smoke test failed on it).

## 0.35.0

- Jet ski: the water is see-through (engine 0.47.1). The craft, rider, ramps, marks, floats and hook draw in the water's refraction, so the stern and the rider's legs show tinted and blurred just under the surface and fade with depth, by about a metre, and weaker at night. A deck under the water no longer shows a foam band and the lime floats no longer glow on the sea.
- Tests: jetski-water (a lit plate and the lowered craft at 0.1 to 1.2 m, day, dusk and night, GL and WebGPU, with controls) and jetski-water-ramp (the old release is the control); the lime gate now rides the start of a race through the wakes.

## 0.34.0

- Jet ski: weather. Every course runs calm, choppy or in a storm. The swell and the chop rise and fall with it, the wind blows harder (it slants the rain and carries the spray), and a rough sea stands higher on the shore. A calm is glassy and mirrors the land; a storm is dark, heavy water under a low sky, rain rings on the surface, spume blown off the crests and lightning that swells and fades.
- Jet ski: a calm shows rocks and shoals by the line, and they are solid; a rough sea covers them. Each course has one way only some seas allow: a short way through the reef past Crater Atoll's lighthouse (awash in a chop or a storm), Cold Sound's arch (shut in a storm, the surge filling it), and on Red Reach, Iron Quay and Gale Bank a slab, a sunken barge and a wreck whose foot only a rough enough sea reaches, for a jump. The course card says which way today's weather opens. The computer riders take an open way and keep off a shut one and off rocks that show.
- Jet ski: once a race a set of big waves comes through the pack (a cliff falling into the sea, rock breaking off the fjord wall, a flash flood, a ship's wake, a rogue set). The waves are in the water: a band of the sea where the swell stands up to 1.7 m higher crosses the course and every craft rides it. A warning on screen, the band on the minimap, a rumble under it; the camera never shakes.
- Jet ski: Stunt mode (two minutes, tricks scored and chained into combos on either craft, the stand-up's submarine, pole stand, flat spin and superman included, a high score kept per course) and Free roam (no rivals, no buoys, no clock), on the courses you have raced to the line.
- Jet ski: the championship is a week: the forecast shows each day's weather and you pick which course to race on which day. The first day races at the courses' own pace and the rivals get a little quicker each day after.
- Jet ski: carrying a turbo past a buoy on its wrong side empties it; the chips flash red and the screen says TURBO LOST, and the first turbo of a race says what risks it.
- Jet ski: fairer. A rider holds on through more: a longer slide, a rougher landing and a trick all but round no longer throw you off, and a knock from a rival puts you down less often. The same mistake again within a few seconds is answered softly, then only by the miss lights; WRONG WAY says it big for four seconds and then quietly.
- Tests: jetski-weather on the cart through romdev, GL and WebGPU, one input timeline a run, each check with a control that must fail; jetski-weather-perf (romdev GPU timing); the newcomer gate can race in a given weather and goes through the week's forecast; the menu gate covers the forecast, Weather and Craft rows; flash-sweep entries for a storm, a calm and the big waves.

## 0.33.1

- Tests: jetski-menu runs on the cart through romdev with the pad alone (a keyboard is a fallback controller, not gated), and the text check covers the stand-up's Controls page and grid.

## 0.33.0

- Jet ski: two kinds of craft, picked on the menu's new Craft row and remembered; the whole field rides the one picked, so a race stays even.
  - Sit-down: the runabout as before, faster on the straights and steady, with a bow rebuilt as a raked beak (the keel sweeps up to it, the foredeck falls to it without the dip it had), mirrors on the cowl, a glove box lid and a boarding step. Its handling is unchanged to the bit.
  - Stand-up: a short, chunky hull with a closed white hood, the racer's own number on a plate and on the hood's shoulders, a splash decal and stripes in their colours, an open foot tray with a rubber mat, and a long thin handlepole hinged at the bow that rides up and down with the rider's hands. The rider stands in the tray, knees a little bent, and kneels in it at a standstill. It tops out lower (27.2 m/s against 30.3 on the same water), planes later (1.9 s from rest against 1.3), carves far tighter leaning back at full lock (a 5.4 m radius against 9.2), sits low and rocks until it planes, and throws its rider sooner in a slide or a crooked landing. A newcomer on the pad finishes the first course in about the sit-down's time (353 s against 323). Tricks of its own: a submarine and a pole stand on the water at speed, a flat spin and a superman in the air; the grid and the Controls page name them, and each rumbles the pad.
  - The rider wears goggles under a peaked helmet, and the wetsuit has its panel seams.
- Tests: jetski-standup measures the two craft from rest on open water in one input timeline a run (top speed, time to plane, turning circle, the stand-up's tricks), the stand-up rider's pose and the craft from the race camera, boots on the tray and gloves on the grips, the hull on the water, and a camera that never shakes, on GL and WebGPU, each with a control that must fail; with --baseline it holds the sit-down to the bits it raced before. jetski-craft-models reads both models: the sit-down's bow a beak (control: the old bow), the stand-up's hood and hull depth (control: a first, thin hull). jetski-newcomer can pick the stand-up on the menu and race the whole first course on either craft (--craft sit|stand|both --finish), reporting falls, time off the plane and sliding; with both, the stand-up must finish within 25 % of the sit-down. It runs again: a counter named like its input helper stopped every run before the race. The flash sweep runs a race of stand-ups.

## 0.32.2

- Sky Fighter: the jet painted. The airframe wears a two-tone scheme (a deep slate upper side over a light grey underside, split along the fuselage) with a fin flash and a tail number on each fin, wingtip bands, a dark anti-glare panel ahead of the windscreen and a matte radome; the panel lines of the model show in the paint, in its roughness and in a normal map that sinks them a little; the nozzles are dark steel with the straw, violet and blue heat bands of a hot exhaust toward the lip, glossier than the paint; the canopy is tinted glass with a pilot under it (a helmet with its visor over a flight suit). The bandits wear their own paint: dark umber over grey with red markings and a red nose band, so they read as the other side. The wreck sections carry the same surfaces. The paint is made by `games/skyfighter/tools/build-jet-livery.mjs` from the model as downloaded (in `assets/source-models/`), painted in object space over the model's own UV layout.
- Sky Fighter: the farmland under Country Fair is pasture and dry meadow in patches a few hundred metres across (a sixth terrain layer, the grass scan graded dry), so the land reads as fields from altitude instead of one green.
- Sky Fighter: a new cover (the painted jet pulling up over the fair, the title as two lines sized like the other covers'), icon, background and screenshots, rendered from the game through romdev.
- Sky Fighter builds against the engine the repository pins (v0.46.0); its program table carries the states the painted surfaces draw.

## 0.32.1

- Sky Fighter: a new cover rendered from the game through romdev: the jet pulling up and banking toward the camera over the fair, lit by the afternoon sun, a balloon and the fairground below it under a deep blue sky, a 720x1080 crop of the frame with the logo.
- Sky Fighter: the jet and the bandits fly with the landing gear up (the model carried it down on every sortie).
- Sky Fighter: a `keyart` debug command (the camera held at an offset from the jet along its heading, the HUD off, the sky's hour) for key art on a cart, where the SKY_ART_* environment does not reach.

## 0.32.0

- Engine v0.46.0 (from v0.44.2): the flash check and GPU timing run through romdev; a test's scripted finger taps on the frame it lands on a native run.
- No strobing, through romdev: the flash sweep runs every entry on the built cart through romdev on GL and WebGPU side by side, with the engine's `flash-check --host romdev`: one `frame({op:'flash'})` call a run (the server steps the frames, filters each in linear light and applies the WCAG 2.3.1 / Harding rules with the 8 Hz strobe control), 232 requests for 64 runs. Every entry passes on both backends, and Arena's co-op control (the old stand-ins) still fails as it must. What the sweep found, and what changed so the flashes swell and fade:
  - Arena: an enemy's rocket flying at a player grew from a dot to a white ball of glow filling that view and lit the wall beside it, three a second. A rocket near a view's eye now dims its light and shrinks its hot exhaust, a blast near one fires a quarter of its flash (the light, the flash sprite, the fire) at 3 m and all of it from 12 m, and a downed view sinks and turns at most 3.6 rad a second, easing in (it whipped from a wall to the open court in two frames).
  - Co-op Platformer: near the founder, speech bubbles popped in, hopped to a clear place and blinked out, 4 flashes in a second over a sixth of the screen. A bubble now swells in over a fifth of a second, glides to its new place, and fades out where it stood when it has to wait.
  - Horde: on a late floor three players firing fans of thick tracers into a crowd pulsed the middle of the screen at the fire rate, 5 flashes in a second and a regular 4.5 Hz flicker. A round is now a slim line of light grown from the muzzle that trails back about the distance between two volleys, with a small hot head, so a gun's volleys are a steady stream.
- Tests: the killer cam gate counts from 64 dead ticks, once the slower turn is done.

## 0.31.3

- Tests: the flash sweep runs on the built carts through romdev, GL and WebGPU, every frame of a stretch taken in one call. Arena's co-op stretch passes on both (it was marked as a known failure): the stand-ins that play the seats in the test build now turn the way a person on a pad does, easing the look stick in and out and staying on the enemy they fight, instead of swinging their views at full speed between two enemies and round every corner. The old stand-in is kept as a control that must still fail. The shipped games are unchanged.

## 0.31.2

- Tux Racer: a new Tux. The same skeleton and moves (the walk-in, the belly slide, the tuck, the jump, the tree hits), with a smooth sculpted body over them in place of the blended spheres of the original model: a fit, streamlined racer with a matte blue-black back, a clean white front up to the chin, a defined head with expressive eyes, flat flippers, and an orange-yellow beak, legs and webbed feet. His feet stand on the snow in the walk-in and his belly rides on it as he slides (he no longer hovers a few centimetres up or sinks his toes in). New cover, icon, background and screenshots with him in them.
- Tests: tuxracer-grounding holds his soles and belly on the snow on the cart, GL and WebGPU.

## 0.31.1

- Tux Racer: a new cover. Tux belly-slides down Bunny Hill toward you in the sun, big in the frame, with the snow spraying behind him and the pines along the slope, rendered from the game itself.

## 0.31.0

- Engine v0.44.2 (from v0.42.0). The menus take touch: a tap works the title, pause, settings and graphics pages, and a tap on the join screen seats you and starts. While a game loads, its first frames draw the shadows and lights play draws instead of leaving out the sunlit parts of the scene (and a red "no program" warning up for good). In split screen the volumetric fog reads as on.
- Every game carries its name for launchers and frontends: Arena, Street Toughs, Co-op Platformer, Crawler, Fighter, Horde, Jetski, Party Pack, Pirates, Sky Fighter and Tux Racer.
- New covers for Arena (a robot charging across the sunlit courtyard), Horde (a soldier firing up at the yard's boss) and Tux Racer (Tux on Bunny Hill), each rendered from the game itself.
- Tests: every game's cart surveyed as a player's machine runs it (no seed, the warm-up under the loading screen, every graphics preset and switch, GL and WebGPU) finds no missing program. jetski-air and jetski-hud-words run again, a few requests a ride instead of one a frame: Jet ski keeps each flight's measures and the words it puts up in its own debug fields. CI checks every cart's launcher art with the engine's check-art. A keyart command in the Arena and Horde autopilot builds, and Tux Racer's key art switches, reach a cart.

## 0.30.0

- Engine v0.42.0 (from v0.38.9, three.c v0.187.7). Terrain reads two cells for its tiling instead of three (Tux Racer, Jet ski and Sky Fighter draw their ground a little faster, with a slightly crisper surface), reflection probes capture at their own size and spread the work over frames, and a distortion no longer splits into rainbow colours.
- Arena FPS: grenades finish fights (full force close up, the bots throw them at a wounded target behind cover and side-step one they can see or hear), every bot goes hunting when nobody has scored for 20 s, a rules row on the setup panel (instagib, rockets only, low gravity, big heads), frag callouts and awards on the results. The sun's shadow covers the whole arena (half of each arena had none). Surfaces laid flush on each other no longer flicker between their two looks as the camera moves. In split screen the damage tint swells and fades at most once a second, and a body right against a view's camera is not drawn in that view.
- Brawler: the first stage is where a newcomer learns the game: its crowd hits softer and its bruiser goes down sooner. Bodies bounce off the edge of the picture and off props for two more blows in the air; the docks' crane drops cargo on a ringed spot and the roof's barrels roll down a marked lane; enemies keep to the street. The regular rowdy enemy is the Heckler. Every character rebuilt to human proportions: fit, athletic builds, legs that stay apart, heavy builds that read as muscle.
- Co-op platformer: five bosses, five fights (the Landlord, the Tax Golem, the Lifeguard, the Regional Manager, the Founder), each attack shown before it lands and a stomp in the tell calls it off, a second phase from half health, each boss in its own colour with a rim that keeps its outline in the caves. A wardrobe on the results card: coins buy hats and scarf colours (saves go to version 6 and carry versions 4 and 5 forward). A boss's words move beside it instead of covering it, and the results card rises whole from the foot of the screen.
- Crawler: thrown axes and hammers leave a ribbon along their flight, and the hero who finds the stair walks down it as the picture fades.
- Fighter: every fighter and the crowd rebuilt to human proportions, athletic builds; Grit is a muscular heavyweight with his bracers on his forearms.
- Horde shooter: the dash goes through the small ones and stops against the big ones; each gun pushes its own way; upgrades that combine (a fan of rounds, cluster rockets, a dash that bowls the small ones over), named on the card. A seat nobody has touched for 20 s holds nobody back: the horde is sized for the players who play, and an idle soldier is carried along instead of holding the camera and the way down.
- Jet ski: lines of floats strung out from each mark, riding the swell, so the course and your speed read close up.
- Party pack: the board forks at every row's end (a shortcut bridge picked in the shop), team rounds in every game and 1 vs 3 rounds for a clear leader, the 6 and 8 round boards whole. The board's words and SHORTCUT labels never overlap, at any text size, and the camera keeps every row and the END in view.
- Pirates: the wind shown and sailed by: flags stream downwind, sails fill on a reach and go slack and shiver into the wind, lines of wind run over the sea, smoke drifts with it, and the computer captains sail by it. Sails tear as a ship takes damage.
- Sky Fighter: PULL UP when the flight path meets the ground inside 3 s; flying into a balloon or blimp costs a third of the airframe instead of the sortie; clouds stay in the sky when the graphics step down to Very Low or Low in flight.
- Tux Racer: the Cup can be won on a first run: each race asks for a share of the herring inside a time limit (Bunny Hill 4 inside 1:00, Twisty Slope 2 inside 0:55, Bumpy Ride 3 inside 0:45), shown on the Cup's card and the HUD and named on the results when missed; Practice keeps the original's numbers. A Tricks mode in Practice (spins and flips paid on a straight landing). Herring are gold fish, the banners, title logo and HUD herring are redrawn sharp, lamps light the gates at night, and the aurora folds slowly. No more missing ground shadows after switching the graphics preset in a race.
- Tests: every game's gate switches reach a cart on romdev (read from the second frame), and the scripts that play through romdev decide every 100 to 300 ms and step the frames between in one request; newcomer gates for the brawler, horde shooter, Sky Fighter and Tux Racer that play from power-on by what the screen shows with a person's reaction time and aim error, beside an idle second pad where the game takes more than one.

## 0.29.1

- Engine v0.38.9 (from v0.38.8). The shell's Settings page has no Screen shake row: no camera shakes, and hits, landings and blasts are felt in the pads.
- Fighter: no strobing in a fast combo. Only one blow in 30 ticks lights up; the others throw a small spray of sparks with no light, at most one spray every 8 ticks, so a flurry no longer flickers. A hit's light swells up over about 5 frames and fades over about 20 instead of jumping on, and a heavy blow lights once instead of twice. Supers and the deciding knockout always light up, and a point-blank beam super still draws its beam, with a softer glow that no longer washes out the attacker. The flash sweep plays the beam super, the deciding knockout, flurries and a heavy blow every 8 ticks.
- Fighter: a soft first match. A session opens against an Easy computer that seldom guards, punishes nothing and gives time, and it steps up to Normal after the first win; in round 1 against a person, Easy and Normal drop a combo before its third hit.
- Fighter: hits look and feel their strength (a light hit is a small pale spray, a heavy one throws embers), and a knockdown spreads dust with a few dark grit chips that land. A super winds up with the camera moving in and the attacker's rim light in their colour, and a beam super starts at the attacker's hands. Strikes wind up, snap and follow through, hit reactions follow the height of the blow, each fighter has a second win pose and an idle rhythm of their own. The crowd answers as a ripple, the deciding knockout plays in slow motion, and a deciding round at low life gets tense music. The select screen has an arcade ladder and a random pick.
- Fighter: the rooftop floor is nine slabs a side, each with its own cast and sheen, some stained and a few cracked, with grime in the joints, so it no longer repeats at fighting distance. The billboard shows an advertisement instead of a flat lilac panel.
- Arena FPS: in team deathmatch the bots go looking for the other team after 12 s without an enemy in sight (the longest stretch without a kill on Foundry is 22 s, was 46). Grenades go off half a second after landing, hit harder close up, and the bots throw them more at a target that just went behind cover.
- Tests: `tests/arenafps-newcomer.mjs` (from power-on through a first deathmatch and back to the setup by what the screen shows, with a pause and resume), `tests/fighter-newcomer.mjs`, fighter-crowd and fighter-slowmo, each with a control that must fail. arenafps-killcam and arenafps-grounding find the autopilot from the build's own record of it and name a tree without that build; hordeshooter-grounding does the same, takes the GPU suite lock, and names a timeout or a signal.

## 0.29.0

- Engine v0.38.8 (from v0.38.3). Its explosion kit swells over a few frames instead of flashing on the first one.
- No strobing. `tests/flash-sweep.mjs` plays a stretch of each game's brightest play (natively, on GL) through the engine's flash check, which holds it to the photosensitive flash limits: at most three general or red flashes a second over a sixth of the screen, small lights switching together, no regular flicker above 3 Hz. Every entry runs a control, the same frames under an 8 Hz full-screen strobe, that must fail. AGENTS.md has a No strobing section. The flashes it found now rise over a few frames and fade over many, and any blink is at 2 Hz or slower:
  - Jet ski: Gale Bank's lightning strokes swell.
  - Co-op platformer: the boss's hurt glow and the invulnerable blink.
  - Arena FPS: the muzzle light follows the aim on an envelope, short of walls; the damage tint and the spawn shimmer are slow swells.
  - Horde shooter: hit glows; the flashlight beam turns after the aim at a limited rate; a held muzzle light stays steady through a burst; slimmer, dimmer tracers; the shield runs out in a 2 Hz blink.
  - Crawler: hit flashes and flash lights. Sky Fighter: the red damage tint swells. Fighter: the super and KO white wash swells and fades. Brawler's teleporter pulse, Party pack's fuse pulses and invulnerable blink and Tux racer's reset blink are 2 Hz or slower.
  - Known failures, waiting on an engine fix (marked in `tests/flash-sweep.json`): arenafps-match and arenafps-coop. In four-view split screen a moving omni light (a muzzle light, an explosion kit light) switches its lit area on and off frame to frame.
- Arena FPS: a killer cam (the downed view turns to whoever downed you and follows them, with their weapon, distance and health left); grenades that arc, bounce and go off 0.8 s after landing, and a melee bash, both used and dodged by the bots, who lead a grenade at where the target will be; a power-up in each arena's middle every 60 s (quad damage, haste, regeneration), its holder glowing its colour.
- Arena FPS: the fighters are rebuilt as soldiers (human proportions, helmet, visor, plates over a matte suit, pouches and pack, guards and boots, a detailed rifle) on the same rig. Skylines past the walls: a hill town on the slopes round the Courtyard's valley, a dusk city of dark blocks and towers with lit windows round the Terraces, hazed toward the sky's horizon colour with distance. The setup rows are all in view, a line says when Auto steps the graphics down, and the title drifts through the arena.
- Brawler: character select before stage 1 (a seat nobody touches is counted down and left out); a lower, closer camera over a shallower street with lane assist; heavier hits (longer hit-stop, a squash and a body thud); a dash, running kick, backfist, a launcher that chains into a juggle, a stomp, and the special's cost won back by landing blows. Droplet blood, darker stains, staggered entrances, a last-hit bar, a grade card and the title's fighters either side of the menu. The first stage shows what the buttons do for its first 15 s. Fog on the Foggy Docks only, as plain height fog, and shadow cascades fitted to the street camera, keeping every stage in its GPU budget.
- Co-op platformer: pits that read as holes; heroes, hats and enemies stand on soft contact blobs instead of throwing shadows on the hills behind; each hero has a rim light in its own colour; the hint line's halves retire once learned; the results card counts each player's coins, stomps, throws and falls and names a winner of each. Four new creatures (a hopper, a dropper on a thread, a shell a stomp shuts and a touch kicks, a slider with a spiked front). Three big coins a level, worth five, shown under the ability chips, on the results card and the map. The frozen head office is furnished. Saves go to version 5: a version 4 save carries forward with its settings, unlocked levels and progress (big coins empty).
- Horde shooter: a dash (4.5 m in 0.2 s, untouchable through it, a recharge ring round the soldier); gun feel (fat tracers, hit flares, recoil, a stagger pose, a sound per gun family and on every kill); a flashlight cone ahead of each gun at every preset and a spot light from Medium; upgrade choices as three cards in the player's corner (the yard slows to 30% while they are up, alone); a contact shadow round every prop and ambient occlusion from Medium; stains and scorches stay on the floor; a score multiplier up to x5; a boss banner and name over its bar. The end screen sits on a dark panel sized to its lines, with a short form when four players or large text would not fit.
- Jet ski: sound (wind, hull slaps, rival engines placed with doppler, a sound per race event, a music loop per course); speed feel (the view widens with speed and leans into carves, speed lines near top speed and under a turbo); a course card on the grid and a rocket start; a finish whose camera rides round the craft while the rivals race on for real times; spray lit by a low sun, foam collars at ramp legs and buoys, cloth that darkens when wet and clear-coated helmet and deck from Medium.
- Party pack: every mini-game is open on a fresh save, and party points unlock hats each person picks. The tournament board has decisions: coins by place, a roll with a place bonus, a shop before anyone moves, a star that costs 10 coins and moves on when bought, coin, take and swap spaces; every third round from the second is 2 vs 2; three awards at the end. Sumo Push, Coin Rush, Tile Drop and Stack Attack keep their 2D rules on 3D sets. A ring-out or a fall plays at half speed for a moment with a splash and a crowd's ooh. Loop Racers' camera follows the pack, Hurdle Dash's runners are larger, and every seat's character has a rim light in its colour.
- Pirates: the island's and the harbors' light is baked (soft palm, hut and hill shadows, dark coves, light bounced off the sand); Very Low and Low lay a blob shadow under each ship. A fair first minute: in a Cooperative Voyage the patrol and the merchant leave a captain alone until it has banked once or fired first, and its harbor keeps it safe. A wind on each map (fastest on the beam, slowest into it; the ash drifts downwind; rougher patches of chop). Cannonballs fly in arcs, with a ring on the water each side where a broadside would land. A hit ship sits lower and lists to the side it was hit, and trails smoke below half its hull. Labels and damage numbers never stack.
- Sky Fighter: a kill swells into a fireball with a white-hot core, a rolling smoke column, a heat ripple and burning pieces that fall trailing smoke, and TARGET DESTROYED is bigger. Bandits trail vapour with a hot exhaust and a warm edge (gold on the ace) and come in pairs or threes; five kills in Coastal Scramble bring in a second flight. A damaged jet or bandit smokes. Very Low and Low draw soft sunlit cloud billboards where the volumes stand. Every fourth round is a thick tracer; the objective cue points at the next target ahead; Steel Tide flies at dusk, and a low pass over open water throws spray for a bonus.
- Tux racer: a ghost of the best run, medal times, a speed camera option, herring chains and a gold herring, low spray, a sunnier contrast, a finish moment; the aurora folds, the boughs carry snow, and the gauge is drawn as shapes.
- Tests: arenafps-killcam, brawler moves and lane gates, coopplatformer-shadows, -rim, -hint, -tally and -save (a stored version 4 save), hordeshooter-grounding and -melee-dash, jetski-finish, -sound-life, -trick-mash, -newcomer and -flash, partypack's shop and unlocks in its idle-seat gate, pirates-first-minute, -labels and -arcs, skyfighter-feel; each with a control that must fail.

## 0.28.0

- Sky Fighter: nothing floats in any mission.
  - A building stands only where the ground under its whole footprint (corners, centre and the ground between) lies within 2.5 m, on the lowest point. Coastal Scramble's town hung blocks off the cliff in the first view, because the slope was only tested along one axis at the centre.
  - Time Warp's alpine village (every one of its 170 houses floated) stands on the valley sides on stone basements that reach into the ground.
  - Barns, silos, farmhouses, workshops, the palace, ministries, churches, the bell tower, the fortress walls, the North Pole, the elf gun crews (their twin barrels now rest on a mount), the presents and the candy canes stand on the lowest ground under them, on a plinth where the ground falls away. Trees stand on the lowest ground under their trunks. A destroyed building's ruin reaches into the ground on a slope. The far city blocks stand on the distant land as it is drawn.
  - Steel Tide's grey slabs, 5 m above the sea, are barges riding in it, and the rigs' legs reach below the wave troughs.
  - Red Fortress's bridges have embankments from the deck ends down to the banks.
- Crawler: a corridor is a line to mow. Light monsters die to one shot at low strength and a kill with damage to spare goes on through the line; deep floors are harder by numbers and spawners. A tileset's first floor is a breather, and a team starting there gets an elixir a player for each tileset passed by and two potions. Each floor ends on a tally card (kills, treasure, food, keys, the best of each). Heroes call out low health, shot food, a theft and more over their heads. The floor banner sits in the band where no hero stands. The rock round the maze is stone in the tileset's colour, the abyss's warm monsters have white-hot edges, the cathedral floor is darker and the Ranger's arrow sheds a streak.
- Tests: `tests/skyfighter-grounding.mjs` checks every prop of every mission against the ground, the sea's wave troughs or a prop that carries it (native build, software GL); its control, the old district placement, must fail in Coastal Scramble and Steel Tide. `tests/crawler-mow.mjs` and `tests/crawler-banner.mjs`, each with a control that must fail.

## 0.27.7

- A second pad that joins and is then put down no longer holds up the player who plays:
  - Fighter: once one seat locks in, the other gets 12 s (the last 6 counted down on screen); then the computer plays it. Before, the select screen waited for ever.
  - Party pack: once one person is ready on a mini-game's instructions card, the card waits 10 s for the rest (a countdown by each seat still out), then starts with everyone. Before, the card waited for ever, and its Start meant ready, so the player could not even pause.
  - Co-op platformer: a seat whose pad is untouched for 5 s holds nobody back. The camera and the bubble rescue follow the players who play, the view glides off the idle one, and it is carried to the group in a bubble. Before, the player was floated back to the idle seat at the start every time, short of level 1's first flag.
  - Pirates: in a shared voyage, a captain whose controller is left alone for 20 s while another person sails goes on autopilot ("P2 AUTOPILOT"), and any of its controls takes the helm back. Before, the idle captain raised the quota and the patrol for the one person playing.
  - Arena FPS: in co-op, a seat untouched for 20 s stays down once downed ("press any button to come back in"), spends no shared lives and does not grow the waves.
- Arena FPS: the program for bullet holes on walls in shadow was missing from the cart, which put a red error banner over the timer two minutes into the first deathmatch and left those holes undrawn.
- Tests: newcomer and idle-seat gates, each the built cart through romdev on GL and WebGPU with a control that must fail: `tests/fighter-idle-seat.mjs`, `tests/partypack-idle-seat.mjs`, `tests/coopplatformer-idle-seat.mjs`, `tests/pirates-idle-seat.mjs`, `tests/arenafps-idle-seat.mjs`. Each of these and the crawler gates tears its romdev host down when it exits. AGENTS.md says every new game needs a newcomer gate and an idle-seat gate.

## 0.27.6

- Engine v0.38.3 (from v0.38.1, and v0.36.1 before 0.27.5). The engine's grounding check judges a wall or a row of stands at its foot nearest the camera and leaves out what stands around the camera, instead of the middle of its box; cascaded sun shadows skip their lookups where no cascade weighs in (frames the same to the bit); a terrain obeys visible. From v0.37.0 and v0.38.0 the 2D renderer gains an HDR canvas, a post chain, soft shadows and global illumination, which the games do not turn on.
- Every game has a program for everything it draws at every preset on GL and WebGPU with the new engine, and the quality range gates pass with the limits of 0.27.2.

## 0.27.5

- Engine v0.38.1: every cart's manifest says which version it is. A release's carts carry the release's version (every cart said 0.1.0 before), and a cart built from any other commit says `<last tag>-dev.g<commit>`, so it is never taken for a release. The engine works the version out from the checkout on every build; `project.cwproj` no longer carries one. Engine v0.37.0 and v0.38.0 (the 2D renderer's HDR canvas, post chain, tiled lights and global illumination) come with it.
- A `v*` tag builds its own carts (it took `main`'s before), and the release checks that every cart's manifest carries the tag's version (`tests/cart-version.mjs`, which every build runs too; its control, a cart rewritten to another version, must fail).

## 0.27.4

- Crawler: the way down reads from the overhead camera on every preset. A shut door's gate now fills its tile with a
  glowing key on its top and warm light either side (from above it read as a low rail); a key is drawn half as big
  again in a strong pool of light; every way down has EXIT over it (DOWN n for a stair that skips floors) in a ring of
  light, with a wide pool of light round the hatch. After 20 seconds on a floor an arrow by the leading hero points the
  way: to the exit, or to the nearest key while a shut door is in the way and nobody holds one.
- Tests: tests/crawler-find-the-way.mjs (the cart through romdev, GL and WebGPU) stands a player on floor 1 until the
  arrow appears, then follows only the arrow to the key, through the door and down to floor 2; its control
  (`sw guide_off 1`) leaves the player on floor 1 with nothing to follow.

## 0.27.3

- Crawler: a seat nobody plays no longer pins the team at the start. A second pad that joined and was then put
  down held the player within one screen of its idle hero, so floor 1's key and exit (more than a screen from the
  start) could not be reached. A hero whose pad has not been touched for five seconds now holds nobody back: the
  view glides over two seconds to the players who play, and the idle hero is carried along beside them when it
  would leave the screen. When nobody plays, everyone counts as before.
- Tests: tests/crawler-left-behind.mjs clears floor 1 on the cart through romdev with the stick, on GL and WebGPU,
  alone and beside an idle seat (the view never jerks), with a control (`sw idle_anchor 1`, the old rule) that must
  stay on floor 1; the crawler level check in CI clears floor 1 with one bot and one or three idle seats, with a
  control that must fail.

## 0.27.2

- Engine v0.36.1: on WebGPU a game's GPU time now includes its reflection probe and sky captures (they were untimed), every frame is timed, and the range gates count a frame as the sum of each pass's average. Arena FPS's WebGPU High reads about 10 ms where it read 9.7.
- The fighter: Low and Very Low light the stage with at most 4 of its omni lights: the rims behind the fighters, then the stage's strongest, without the explosion flashes. On the select screen the portrait's key and fill take the stage lights' places. Medium and up light every one, as before.
- GPU time on Very Low and Low as a share of High (1080p, Radeon 890M, GL / WebGPU, measured on a quiet machine): Pirates 0.22 / 0.20 and 0.37 / 0.33; Jetski 0.18 / 0.18 and 0.34 / 0.34; Arena FPS 0.23 / 0.22 and 0.31 / 0.30; Tux Racer 0.35 / 0.38 and 0.43 / 0.48; Sky Fighter 0.31 / 0.35 and 0.52 / 0.57; the co-op platformer 0.38 / 0.35 and 0.49 / 0.46; the fighter 0.45 / 0.45 and 0.57 / 0.59; the brawler 0.62 / 0.56 and 0.78 / 0.74; the horde shooter 0.51 / 0.50 and 0.65 / 0.63; crawler 0.58 / 0.53 and 0.69 / 0.65; the party pack 1.01 and 1.00 on GL. The range gates hold each game to these shares plus 0.06 (Pirates, Jetski and Arena FPS to Very Low 0.3 and Low 0.45 of High).

## 0.27.1

- The game's HUD goes away under the pause menu, its settings and the join screen in every game on the
  game shell (Arena FPS, the brawler, the co-op platformer, the crawler, the fighter, the horde shooter,
  Jetski and the party pack), so the menu stands alone at large text (the engine's cw_shell_hud_shown).
  The party pack keeps its mini-game in view and hides only its panels and banners.
- Party pack: its text reaches the full 200% size on its own stage (an engine fix since v0.35.0), and
  the screens are laid out for it: the tournament-over podium labels keep below the heading and stack
  instead of running into each other, and the results heading no longer sits on the score strip.
- Party pack: Blast Ring draws everything once Auto steps down to Very Low in the middle of a round
  (three programs were missing from its table).
- Co-op platformer: a sign's caption never sits on a player marker, a boss's words and what players
  say never stack (words wait for a clear place), and the ability chips under the player panels keep
  the level name and the markers below them; the results card hides them instead of cutting them.
- Tests: coopplatformer-words and coopplatformer-words-boss (four players at 200% text, each with a
  control that must fail); the party pack's tournament-over screen in its text check;
  skyfighter-settings checks the native save holds the current graphics word and that the row wraps
  from Ultra to Very Low (it still expected the four-preset values); coopplatformer-signs counts the
  frames its caption now waits for a marker to move.

## 0.27.0

- Engine v0.36.0: Low and Very Low cost less GPU time with the same picture or close to it. Both draw the
  scene into a smaller HDR target (half the bytes a pixel), and Low runs the fog, the edge smoothing and
  bloom inside one final pass, with a lighter first bloom level. Low draws no volumetric fog or heat haze;
  a game whose fog is volumetric (Arena FPS, Sky Fighter, the co-op platformer) now draws it as plain
  height fog on Low and Very Low, where Very Low drew none before.
- Arena FPS: Low and Very Low draw the arena after a depth pass (each pixel of its stacked halls, roofs
  and girders is shaded once) and filter its textures less steeply at grazing angles (4x on Low, 2x on
  Very Low, 8x from Medium up).
- Tux Racer: Low draws the Very Low snow terrain tier.
- GPU time on Very Low and Low as a share of High (1080p, Radeon 890M, GL / WebGPU), before -> after:
  Pirates 0.22 / 0.27 -> 0.22 / 0.23 and 0.39 / 0.47 -> 0.37 / 0.36; Jetski 0.26 / 0.21 -> 0.19 / 0.23
  and 0.42 / 0.51 -> 0.34 / 0.42; Arena FPS 0.48 / 0.42 -> 0.23 / 0.24 and 0.62 / 0.59 -> 0.31 / 0.31;
  Tux Racer 0.39 / 0.45 -> 0.35 / 0.38 and 0.60 / 0.77 -> 0.43 / 0.45; Sky Fighter 0.34 / 0.41 -> 0.32 /
  0.37 and 0.68 / 0.77 -> 0.54 / 0.65; the co-op platformer 0.37 / 0.34 -> 0.37 / 0.33 and 0.65 / 0.57 ->
  0.50 / 0.43; the fighter 0.54 / 0.56 -> 0.48 / 0.51 and 0.73 / 0.76 -> 0.63 / 0.65; the brawler 0.66 /
  0.63 -> 0.58 / 0.55 and 0.88 / 0.88 -> 0.75 / 0.76; the horde shooter 0.69 / 0.72 -> 0.50 / 0.50 and
  0.95 / 1.00 -> 0.63 / 0.60; crawler 0.67 / 0.66 -> 0.60 / 0.54 and 0.92 / 0.89 -> 0.67 / 0.59; the party
  pack 1.00 -> 0.99 on GL (its cost is its 2D drawing, which no preset changes).
- The range gates hold each game to these shares (Pirates, Jetski and Arena FPS to Very Low 0.3 and Low
  0.45 of High); the party pack is measured on GL only, since WebGPU does not time its 2D pass.

## 0.26.1

- Engine v0.34.3: control hints for movement show the d-pad, with the arms to press solid, wherever the d-pad and
  the left stick both move: moving in Arena FPS, the horde shooter, the brawler, the crawler, the co-op platformer,
  the fighter and every party pack mini-game, sailing in Pirates, flying in Sky Fighter, steering and leaning in
  Jetski, and the menus. A single direction (Jetski's lean back) lights its one arm. Actions only the right stick
  does, looking in Arena FPS and Sky Fighter, still show the stick.
- The graphics page keeps every row on screen at 200% text: its names and values are laid out from their measured
  widths.

## 0.26.0

- Engine v0.34.1: text you can read on a small screen. Every game's Settings now has Text size (100%,
  125%, 150%, 200%) and Text background (Off, Outline, Panel: a dark outline or a dark panel behind
  text over the scene). Both are saved. Shell games get the rows from the game shell; Sky Fighter and
  Tux Racer add them to their own settings (Tux Racer gains a Settings page), Jetski to its Audio and
  text page, and Pirates sets both from its title and pause screens with a button each.
- Every game's text meets one floor at 100%: body text (HUD values, menus, hints, results) at least
  26 px at 1080 lines (2.4% of the screen height), nothing anywhere under 18 px (1.7%). Title logos
  drawn as text are marked as art and left as they are.
- Every HUD, menu and results screen is laid out from measured text, so at 200% nothing overlaps or
  runs off screen; long menus and lists scroll with the selection, and wide hint lines break into lines.
- Each game has `tests/<game>-text.json`, its screens for the engine's `tools/check-text.mjs`, checked at
  every text size at 1920x1080 and 1280x800. Every gate now fails a run that draws text under the floor.
- Pirates: the ship, harbor and captain panel labels (17 to 22 px at 1080 lines before) are body size
  now; the HUD lays out from measured text, labels keep clear of the top bar and the captain panels,
  and the world labels step aside under the pause and results boxes.
- Sky Fighter: the HUD (speed and altitude blocks, warnings, status panel, notices) is stacked by
  measured height; the title tiles, controls table and settings are measured and scroll when they do not
  fit; small labels (11 px on its 540-line canvas) are at least 13.
- Jetski: the menus scroll with their selection, the Controls page puts a control under its label when
  both do not fit, and the results table is measured; the hint line is larger.
- Party pack: every mini-game's HUD, intro card and results grow with the text; the free play picker
  (whose last row was off screen) and the trophy room scroll.
- Tux Racer, Arena FPS, the brawler, the co-op platformer, crawler, the fighter and the horde shooter:
  HUD values, menus and results at the body size and laid out for 200%, split-screen cards included.

## 0.25.0

- Engine v0.33.1: Very Low draws every lit surface with a cheaper lighting model (the same colours,
  textures and normal maps, a simpler highlight, no reflections sampled), runs the fog and edge
  smoothing inside one final pass, and reads the ground textures once. Every game regenerated its
  program tables for it and passes its quality sweep on Very Low with nothing missing.
- Tux Racer: the Terrain setting gains a Very Low value (the cheaper ground), picked by the Very Low
  preset. Its Ultra value is gone (the Ultra preset already drew High's terrain).
- GPU time on Very Low against High (1080p, Radeon 890M, GL): Pirates 1.4 against 5.7 ms, Jetski
  1.5 against 7.5 ms, Sky Fighter 2.1 against 6.6 ms, the co-op platformer 1.6 against 4.2 ms, Arena
  FPS 3.8 against 9.9 ms, Tux Racer 1.9 against 4.7 ms, the fighter 3.2 against 5.9 ms, the brawler
  2.0 against 3.2 ms, crawler 1.7 against 2.5 ms, the horde shooter 1.3 against 1.9 ms.
- The range gates hold each game's Very Low share of High to these numbers.

## 0.24.0

- New game: crawler, a co-op maze dungeon crawler for one to four players on one shared top-down
  screen. 120 floors in six tilesets (the crypt, the sewers, the foundry, the grotto, the cathedral and the abyss),
  each a maze with spawners pouring monsters out, locked doors and their keys, food, potions, treasure and a stair
  down; health drains all the time and food gives it back. Four heroes (the Brute, the Warden, the Mage and the
  Ranger), twelve kinds of monster, sixteen charms and six elixirs. The floors are generated in bulk and checked in
  CI: every exit reachable with the keys on the way, nothing in a wall, every prop grounded, every floor's light
  baked and current, and every floor cleared by bots. The spawners keep pouring, but one screen holds at most 120
  monsters, so a corridor reads as a line to shoot through.
- Crawler ships with its launcher art, HUD and menu text of at least 26 px at 1080p (2.4% of the screen
  height), button prompts on every control hint and the Very Low preset.

## 0.23.0

- Every game carries its own launcher art (engine v0.32.0, wasmcart 0.38.0): an icon, a cover
  with the game's name, a background, a logo, the title screen and three to five labelled
  screenshots of real play, with a one or two sentence description and the author, packed under
  `art/` in each `.wasc`. A launcher that knows the manifest's `art` shows them without running
  the cart; a host that does not runs the cart as before. The pictures live in
  `games/<game>/art`, named in its `art.json`, and `tests/cart-art.mjs` checks every release cart
  carries them.
- Tux Racer: a race started on a course directly draws Tux's shadow again (a program state was
  missing from its table).

## 0.22.0

- Engine v0.31.0: every game has a Very Low graphics preset below Low, for handhelds and older
  laptops. It keeps the full resolution and gives up what costs most: shadow maps shrink to the sun
  alone with small objects left out (characters and props keep their shadows), no multisampling,
  bloom, ambient occlusion, volumetric fog, reflections or distortion, fewer particles and less
  grass, and a cheaper water surface that keeps its shore foam and wakes. Low and Medium also drop
  the 4x multisampling now. Auto (the default in Pirates and Arena FPS) walks down one setting at a
  time and jumps straight to the level a slow device needs within a few seconds of play.
- The resolution setting is its own choice: picking a preset no longer resets it.
- Pirates: on Very Low the GPU time is about a quarter of High's (1.5 ms against 5.5 ms on a
  Radeon 890M at 1080p) and the cart's CPU time per frame about 40% (1.2 ms against 3.1 ms):
  palms, plants and rocks draw at a coarser level of detail (new Scenery detail setting), the
  island and ports cast no shadow, and the sea uses the cheaper surface. The engine now handles the
  multisampling Pirates used to switch itself.
- Measured on Very Low against High (GPU time, 1080p, Radeon 890M, GL): Jetski 2.4 against 7.5 ms,
  Arena FPS 4.8 against 9.7 ms, the co-op platformer 2.5 against 5.1 ms, Tux Racer 2.3 against
  4.7 ms, Sky Fighter 3.3 against 6.6 ms.
- tuxracer keeps the larger graphics settings word in its save; older saves still load.

## 0.21.2

- Pirates: graphics quality is automatic. On a device that cannot hold the frame rate the game
  steps down from High to Medium (no 4x multisampling, a half-size water grid, no water
  refraction) and then Low (also no island or port shadows), and remembers the level it reached.
  Medium takes about half of High's GPU time and Low about 40%; a desktop that holds the frame
  rate keeps High.

## 0.21.1

- Engine v0.30.1: the analog stick prompt is a picture of a thumbstick, with the other stick shown
  smaller beside it, instead of a ring and dot that read as an eye. Single-letter keys are drawn
  larger so they read in small hint text.

## 0.21.0

- Every game shows its controls with the engine's button prompts (engine v0.30.0). On a pad a
  four-dot diamond marks the face button to press, with shoulder, trigger and stick pictures for
  the rest; on a keyboard it shows the key. Prompts follow whichever device each player last
  used and follow rebinding, so the hint always names the button that does the job.
- partypack: Beat Box lanes are the west, south and east face buttons, left to right. Quick Quiz
  answers sit in a diamond that matches the face buttons, and Echo's pads show their buttons.
- pirates: each broadside has its own button, so the hint shows which one fires left and which
  fires right. Pads without analog triggers fire the left side on the left shoulder.
- pirates: larger hint text, a taller cannon bar, and the harbor panel sits higher.
- skyfighter: flares also fire on Back, for pads without triggers. Keyboard players see their roll
  keys; stick look is marked as pad only.
- tuxracer: the cup screen and race end show their buttons as prompts.
- The game READMEs name buttons by position instead of by letter.

## 0.20.2

- pirates: shore stones are lumpier and lopsided, sit deeper in the sand, and are lighter so they
  stay readable in palm shade.

## 0.20.1

- pirates: shore rocks are weathered grey and tan stone in three shapes instead of smooth dark
  boulders, and each one leans with the beach so its whole base sits in the sand.

## 0.20.0

- pirates: a new game. Sail with one to four players on one screen: collect cargo, bank it and
  repair at your harbor, buy ship upgrades you can see on the hull, and trade broadsides with
  rivals. Play solo or together against computer captains, or race each other for treasure, free
  for all or in teams, on a volcanic island chain or a calmer palm lagoon.

## 0.19.0

- jetski: two bigger ramps each on Crater Atoll, Cold Sound, Iron Quay and Gale Bank, good for
  about 40% more air than a normal ramp. Rival riders take them too.
- jetski: flips. Press X in the air with the stick back for a back flip or forward for a front
  flip; the camera swings to the side to show it. A flip that isn't finished throws the rider.
- jetski: a kick out on Y (key I) while in the air.
- jetski: hold the stick forward in the air to point the nose down. Going in nose first takes
  the craft under the water for a moment and back up with most of its speed. Landing tail first
  or flat is a wipeout.
- jetski: trick words from the last race no longer show at the start of the next one.
- jetski: the distance to the next mark moves clear of the countdown and other words on screen.
- jetski: the underside of the craft is lighter, with a red keel, so it reads in a flip.
- jetski: rival riders keep the nose down through long jumps instead of landing tail first.
- jetski: more shrubs on Crater Atoll and more rocks and plants on Red Reach's banks.

## 0.18.3

- coopplatformer: signs are a fixed caption that fades across when a player reaches them,
  instead of a panel that jumped around to avoid players.
- coopplatformer: the camera stops at a level's end wall, so a boss arena no longer shows half
  a screen of wall.
- coopplatformer: bosses stay clear of the walls, so their arms don't go through them, and you
  get a little more room behind them.
- coopplatformer: a boss's words are a caption, clear of the player markers, and speech bubbles
  stay off markers and players.
- coopplatformer: the results card and fake finish banner are solid, with no labels showing
  through.

## 0.18.2

- coopplatformer: a sign's panel stays solid and steps aside from a player, instead of going
  see-through on top of them.
- coopplatformer: the results card keeps player portraits and a long closing line off the line
  below them.

## 0.18.1

- All games: cartwheel-engine v0.29.1. A paused scene holds still, including the water, and
  steep terrain walls no longer catch bright shards of light at a grazing angle.
- Water near the shore no longer shows dark slivers where its refraction crossed the shoreline.

## 0.18.0

- jetski: a hard hit from another craft at speed can put one rider or both in the water. A rider
  taken on the flank goes down more often than the one who hit them, and a side-by-side rub
  never does.
- jetski: a race reached from the results page starts right behind your craft. The camera used
  to fly in from the last course, and could show a frame from under the sea.

## 0.17.0

- coopplatformer: saves from earlier versions start over.
- coopplatformer: all five worlds, 25 levels, and the old single level is gone. Each level
  ends its own way: a chase, a piano recital, a collapsing bridge, a corridor of presses, a
  cannon relay.
- coopplatformer: grab and throw a friend with the left shoulder.
- coopplatformer: coins that bite, signs that explode and a fake finish.
- coopplatformer: graves that get ruder as they pile up, and an incident report at the end of
  each level.
- coopplatformer: bosses that differ by colour, hat and lines, and three that behave
  differently. All the secrets in a level earn a terrible hat.
- coopplatformer: a falling player stays in view from above the lip of a pit, and pits have a
  dark back wall.
- coopplatformer: new ground with sediment beds and buried junk, a near layer in front of the
  action, and icicles.
- coopplatformer: coins climb a scale as you collect them, and a jump off something moving
  keeps its momentum.

## 0.16.0

- jetski: turbo you spend. Right shoulder or L fires it, and past full power a buoy or trick
  charges up to three shots.
- jetski: the pack races you: rivals close up and ease off, and don't wait for a stopped rider.
- jetski: fair landings. A hop off the sea keeps its speed, and nose dives still cost.
- jetski: real crashes. A glance slides off and a square hit is a wipeout, and you're moving
  again in about 1.6 seconds, with sound, rumble and spray.
- jetski: your place holds steady instead of flickering, with your neighbours' names and gaps
  under it. Rivals still out at the finish get an estimated time.
- jetski: every action now answers with at least two of a popup, a sound, rumble or spray.
- jetski: no more lime patches on the water on WebGPU.
- jetski: the cliffs on Cold Sound and Red Reach read as rock faces from a distance, Gale
  Bank's skerries are steep rock, and Crater Atoll's walls lose a comb of regular teeth.

## 0.15.1

- jetski: Crater Atoll's cliffs read as rock faces from a distance: spurs, gullies, ledges and
  uneven rock beds, with new rock textures. The other four courses follow in later releases.
- jetski: all five courses lose a grid of straight seams on their steep ground.

## 0.15.0

- coopplatformer: hold West to run and press South to jump, so a running jump goes more than
  twice as far as a standing one. Dash moves to the right shoulder. On a keyboard, Shift or X
  runs and C or F dashes.
- coopplatformer: touch screens get controls: a stick, A, RUN and DASH.
- coopplatformer: world 1, five long levels with a boss, signs and level names. The old level
  follows it for now. Worlds 2 to 5 come in later releases.
- coopplatformer: music, original tracks for the title, world 1 and bosses.
- coopplatformer: bad days. Saws, presses and falling pianos are always a gory gag, lava,
  spikes and enemies sometimes, with blood, bones, stains and a remark from a friend. Land on
  a friend's head and you flatten them.
- coopplatformer: saves from earlier versions start over.

## 0.14.0

- jetski: a minimap, bottom left, with no panel behind it: the course, your rivals, the buoys
  with the next one ringed, and you as an arrow.
- jetski: every ramp can be reached between one buoy and the next. Ramps sit on the line or
  about 20 m off it, and the shortcuts and three-ramp clusters are gone.
- jetski: a small hop off a wave no longer costs speed when you ask nothing of the craft.

## 0.13.2

- skyfighter: the settings menu reaches Ultra graphics. Left and right cycled through only
  Low, Medium and High.

## 0.13.1

- coopplatformer: coins stand up and spin face on. They lay flat and turned edge on before.
- coopplatformer: every coin and room can be reached. Each mound room has a wooden hatch in
  its roof (Down + Jump in, jump and air jump out), so its coins no longer need the dash,
  which you find long after you see those rooms. The coin stuck in the cave wall is gone.

## 0.13.0

- jetski: three new courses, five in all: Red Reach, a river in a red canyon whose current
  carries you; Iron Quay, a port at night with a tanker under way; Gale Bank, an open-sea
  squall whose swell builds through the race.
- jetski: cliffs show less of the rock texture's repeat (engine v0.29.0).
- jetski: buoys you can find: tall masts with arrow boards, an on-screen pointer to the next
  buoy, and a WRONG WAY warning.
- jetski: six different riders, and a craft slides along a ship's hull instead of pinning.
- All games: engine v0.29.0. Every game has a gate that every graphics preset draws
  everything.

## 0.12.8

- Street Toughs: the heckler has a real beer gut: round, full from the ribs down to a fold
  over his belt, with his T-shirt draped over it, a belly that bounces, and a cap that
  no longer hides his eyes.
- Street Toughs: the men's tops are T-shirts with the sleeves cut off, not straps.
- Street Toughs: the creep wears dirty white briefs and dark socks on bare hairy legs. When
  he flashes, his coat opens with his arms and he turns to show you.

## 0.12.7

- partypack: at Low graphics, Blast Ring keeps its arena and players for the whole round.
  0.12.6 fixed only the first part of a round.
- jetski: pines and palms use simpler far versions past 140 m, about 400,000 fewer
  triangles a frame where a course's trees are in view.

## 0.12.6

- jetski: each course now has 12 ramps, with a cluster of three side by side where the
  course opens up and two shortcut ramps well off the racing line, aimed at the correct
  side of the next buoy.
- jetski: computer riders miss fewer buoys around the ramps on Cold Sound.
- fighter: at Low graphics, fighters and the crowd no longer lose their skin and heads.
- partypack: at Low graphics, Blast Ring no longer loses its arena and all four players.

## 0.12.5

- Street Toughs: all 18 characters have human heads and human proportions, about 7.5 heads
  tall with real jaws, chins and short thick necks, in place of round heads on oversized
  bodies. Bodies came in to match: shoulders, waists, hips, knees and calves, hands and
  feet. Faces have sunk eyes, hairlines that grow out of the skin and less rubbery skin.

## 0.12.4

- jetski: the ramps look like steel that has been out there a while: panel seams, rust
  runs, tyre scuffs, hazard stripes worn at the lip, and heavy side girders that show on
  approach. The hard white foam edge over their low end is gone.
- jetski: on the atoll a fill light from opposite the low sun keeps backlit decks, riders
  and land from going black.
- jetski: Low and Medium graphics no longer skip draws or show the red missing shader
  banner.

## 0.12.3

- jetski: the tan bands across Cold Sound's water are gone: they were the sky's sandy
  default ground colour reflected on the backs of waves.
- jetski: Cold Sound's arch is broken granite with moss and a tide stain, not a smooth
  blob.

## 0.12.2

- jetski: the hard-edged light patches behind the rider are gone: they were the skyline
  mirrored on the water, and stronger ripples now break it up. The sea looks busier and
  glitters more on both courses.

## 0.12.1

- hordeshooter: Start answers on the panels before a match, and the wait after pressing
  play is gone: the floor builds under the loading screen, with a progress bar.

## 0.12.0

- jetski: new ramps, and more of them: 9 on the atoll and 10 on Cold Sound. They are
  rigid steel structures on piles, 18 m wide and 40 m long, with an orange lip. They
  don't move, so a jump is the same every time, up to about 9 m high. The swell is held
  down around each one.
- jetski: computer riders use the ramps too.
- jetski: a buoy pass now counts out to 48 m on the correct side, up from 34 m, so
  coming off a ramp doesn't lose you the buoy.

## 0.11.2

- Street Toughs: enemies and heroes no longer flash in the middle of the screen in
  their bind pose when they appear.
- Street Toughs: Start answers on the panels before a match, and the wait after
  pressing play is gone: the stage builds under the loading screen, with a progress bar.
- partypack: Start confirms on the hub, picker, boards, intro and results, and pauses
  in play. B on the hub goes to the title.
- arenafps, fighter, partypack: a pad unplugged on a panel frees its seat.

## 0.11.1

- All games now run on cartwheel-engine v0.28.5. Water reads its floor map and
  ripples where the surface is drawn again, so foam sits where it was made and reads
  whiter and crisper, in every game with water. v0.26.0 had changed this by accident.
- jetski: the rocks come back on both courses, kept off true cliffs so they don't hang.
- coopplatformer: the heroes on the join screen follow who has joined.

## 0.11.0

- All games now run on cartwheel-engine v0.28.4. Shaders compile during the warm-up
  for things the camera can't see yet, so they should no longer compile mid-game.
- jetski: a second course, Cold Sound: a grey morning in a granite fjord, with its
  own light, pines and longer swell. The tide falls through the race. At high tide a
  drowned arch shuts the cut through the headland; at low tide it's the short way home.
- jetski: floating ramps no longer hover above big swells. They fit the water at all
  four corners and sit deeper in it, on both courses.
- jetski: boulders no longer hang in the air off cliffs and sea stacks. The atoll has
  fewer rocks around its shores as a result.
- coopplatformer: four kinds of draw that were missing their shaders, so they did not
  draw when the camera reached them, now have them.
- arenafps: Start begins or continues on the setup and results panels instead of
  opening the pause menu, and the title and join screens now click.
- fighter: Start locks in on character select and means rematch on the result screen.

## 0.10.0

- jetski: four floating ramps on the racing line that ride the swell, for big air:
  about 1.8 seconds airborne in the test, against 0.8 beside the ramp.
- jetski: tricks are one press in the air. Computer racers don't aim for ramps yet,
  and the ramps are a plain first pass.

## 0.9.0

- arenafps: a new default difficulty for someone new. The levels are now EASY,
  NORMAL, VETERAN (the old NORMAL) and HARD. Bots notice you inside a view cone,
  pad aim assist is stronger, and you spawn facing open space, not a wall. A match
  is first to 25 frags, or 8 minutes.
- arenafps: recoil no longer moves the camera: the rifle's burst walks its shots
  and the gun model kicks. Separate sounds for a hit, a head shot and a frag, a head
  shot marker, streaks, who downed you, and the controls shown for the first 9 s.
- arenafps: rebuilt guns with hands in view, a star muzzle flash, pickups as models
  over a lit spot, round jump pads, fuller fighter limbs, finer sparks and dust.
  Shadowed walls and guns are no longer black. A three-player split shows the arena
  and scores in the fourth quadrant.

## 0.8.2

- All games now run on cartwheel-engine v0.28.1.
- jetski: wave crests read as crests, with lighter water and foam at the top where
  one stands close. Not every crest shows foam yet.
- jetski: the hull stays on the water when climbing big waves at speed. It used to
  sink out of sight under its rider.
- jetski: a brighter sea, and the menu pages go back to the row that opened them.

## 0.8.1

- All games now run on cartwheel-engine v0.28.0.
- Join screens answer Start. A pad that hasn't joined takes a free seat and the
  match starts, Start works on the title screen, and every press gets a sound
  and "Starting..." on that same frame. Presses are no longer lost on displays
  faster than 60 Hz.
- Wave crests no longer turn black. Crests are still darker than they should be
  in jetski; more on that to come.
- Low, Medium and Auto graphics no longer lower the render resolution, so they
  cost more GPU than before on a weak machine.

## 0.8.0

- jetski: a real menu, with a pause menu in the race. There's one course so far,
  so the championship is one race for now.
- jetski: handling that answers the rider. Pull back while steering to carve much
  tighter, full stick at top speed scrubs speed, and the hardest turns can throw
  you off, with control back in under 3 seconds. A flat landing keeps its speed
  and a nose-down one loses a lot of it, unless you lean back.
- jetski: leaving the course for 5 seconds disqualifies you, and so do 5 missed
  buoys.
- jetski: a new attract loop, shot from above the water.

## 0.7.3

- Street Toughs has a stupider subtitle: "they are tough and this is a street".

## 0.7.2

- brawler is now called Street Toughs. The cart file is still `brawler.wasc`.

## 0.7.1

- jetski: a beached craft no longer spins on the sand. Throttle drives it back
  to the water, in about 3 seconds in the test, and with no throttle it slides
  back slowly.
- jetski: the spray from the jet stays behind the rider.

## 0.7.0

- jetski, a new game: a wave racing game on one evening's water. Six riders
  race three laps around a volcanic atoll, from a lagoon out across open sea.
  The swells throw you into the air, the sea builds from lap to lap, and each
  buoy passed on the correct side raises your top speed. This is a first
  version: one player, one course, and more polish to come.
- All games now run on cartwheel-engine v0.26.0, which adds open sea water.
- brawler: Dolly joins as the fourth fighter. Runs about twice as fast on the
  GPU: under 5 ms at 1080p on a Radeon 890M on a quiet machine, with baked
  street lighting. The fog is gone for now, including on the Foggy Docks.
- brawler: Arthur combs his hair in view, in an amber comb, and markers stay
  with fallen fighters.
- fighter: no more infinite combos. A juggle ends after three hits, a fourth
  shows JUGGLE OVER with a whoosh, and hitstun shortens over a long combo.
- fighter: Beam and Wide beam hit once for 400 damage and then fly on. Blocked,
  they chip 50 and don't break the guard.
- fighter: the computer reads repeats, so spamming one move stops working. Hard
  beat all 22 one-move bots in the test, normal loses to 5.
- fighter: knockdowns no longer trap a fallen player, fighters keep facing each
  other, Vex has 950 life, and training callouts sit clear of the move list.

## 0.6.0

- All 8 games now run on cartwheel-engine v0.25.0 (three.c v0.187.2, three.js
  r187). Gameplay is unchanged. The visible differences are very small: the
  largest is in arenafps, where about 1.5% of pixels shift slightly on metal
  and walls. Every game was checked on both GL and WebGPU.
- arenafps: split screen costs less GPU time on the new engine, most of all on
  WebGPU (11.9 ms down to 8.9 ms with four players in a short test on a Radeon
  890M at 1080p).

## 0.5.3

- coopplatformer: no more fire floating in the air: each flame sits in its
  own brazier, and the torches are standing braziers (iron cressets in the
  caves, bronze bowls on pedestals in the ruins).
- coopplatformer: the moving platform is a carved stone slab, floating wooden
  ledges are decks on posts (basalt piers over lava), and the grey seam lines
  across the rock are gone. Cracked blocks use the region's stone, and wall
  textures no longer repeat every 4 m.
- coopplatformer: the camera no longer looks under the world from a pit,
  rescue tags and player markers no longer overlap each other or the panels,
  and the respawn blink can't hide the whole group.

## 0.5.2

- hordeshooter: the floor guns you can now see. The arc caster draws jagged
  blue-white bolts between the enemies it chains through, with a wider flash
  across water; the frost lance is a long blue-white beam that tints chilled
  enemies, crusts frozen ones in ice and bursts them into shards; the saint's
  wheel is a spinning golden ring with a trail, sparking on each bounce on
  its way back to the thrower.

## 0.5.1

- hordeshooter: each floor brings its own gun, found on its power-up spots
  and in boss caches from that floor down: the arc caster (lightning that
  jumps between enemies and through water), the stake repeater (pierces
  three and pins the last), the slag mortar (over cover, leaves burning
  pools), the seeker swarm (eight homing rockets), the saint's wheel
  (bounces and returns), the frost lance (slows, freezes, shatters) and the
  hellfire lance (a ramping beam that sets enemies alight).
- hordeshooter: the cathedral boss's choir beam stops at columns and pews,
  and the last boss's legion brings golden elites that drop caches. Bosses
  no longer get knocked out of reach or stuck behind furniture, and a crash
  on the deepest floors (the cache gun pool) is fixed.

## 0.5.0

hordeshooter is an eight-floor descent.

- Eight floors, each its own place with its own baked light: the yard, the
  drowned sluice, the ossuary, the foundry, the grotto, the cathedral, the
  rift and the core, darker and stranger the deeper you go.
- A new creature on each floor (skitters that spring and swim, bonewalkers
  that rise again from their bone piles, slagborn that lob burning slag,
  sporelings that burst into slowing spores, penitents, gargoyles,
  hellhounds) and floor hazards: water slows, molten strips burn, spore beds
  slow.
- A named boss on each floor with telegraphed attacks: Vhessa, Ossivar,
  Anvilgrave, Mother Mycel, Seraphel, Khar-Vaal and the Unmaker.
- Loot: a fallen boss drops three to five caches, each a gun from the
  floor's pool at a rarity shown by its glow; rarer guns hit harder, pierce
  further and last longer.
- Every floor's late wave draws in under 3.1 ms of GPU time on a Radeon 890M
  at 1080p, on GL and on WebGPU.

## 0.4.2

- brawler: a fighter hit in mid jump no longer floats: a staggered body in
  the air keeps falling, and anyone left above the ground falls. The player's
  controls are as they were in 0.3.0; a new gate drives walking, jumps, jump
  kicks, combos and grabs with human-like input.
- brawler: faces that read from the game camera (a big man flinches with a
  sweat drop, a small one snarls, the creep beams with hearts), bright red
  gore on the street and the fighters, a softer hit flash, the heckler out of
  shape (thin arms, a belly over his belt, the red cap always), lighter skin
  tones for him.
- hordeshooter: the descent begins. The run is eight floors of five or six
  waves, each ending in a boss; when the boss falls the rest of the horde
  burns to ash and a hatch opens in the centre, and a player stepping in
  takes the team down to the next floor with their levels and score. The
  deeper floors' own maps, monsters and bosses follow in the next release.

## 0.4.1

- hordeshooter: the creatures attack. An enemy next to a player winds up,
  strikes and recovers (an attack animation per kind: runner claws and
  lunges, brute smash, bloater slam, boss sweep), facing its target; damage
  lands on the strike frame and only if the player is still in reach, so a
  step away dodges it. Slash streaks, blood and pad rumble on a hit. No
  measurable GPU cost.
- brawler: Rook in a plain black tee instead of the leather jacket, so he no
  longer reads like Arthur. The trucker is now the heckler.

## 0.4.0

All eight games on cartwheel-engine v0.23.1.

- hordeshooter: about three times faster on the GPU at full 1080p (late wave,
  2000 enemies: 12.2 to about 3.7 ms on GL and 11.1 to about 3.7 ms on
  WebGPU on a Radeon 890M), redrawn the way weak-GPU games do it: the yard and
  its floodlights baked into a lightmap with soft shadows, light probes for
  the crowd, blob shadows and light pools, puddles on a baked reflection,
  light-shaft cards instead of volumetric fog, one particle system per pool
  of one-shot effects. Never a lower render resolution. No more camera
  shake: explosions, hits and heavy weapons rumble each player's own pad.
  The crowd is a neutral grey instead of mauve.
- brawler: boss fights about a minute solo (they took two to three, and some
  never ended), every enemy his own skin tone and clothes, two new enemies
  (the heckler in his red "Dumb" cap, the creep in the trench coat who enjoys
  being hit), blood and gore, faces that show fear, anger or delight when
  hit, Arthur's pompadour rebuilt. No camera shake: big hits rumble the pad.
- fighter: held directions walk (diagonals too), one press of up jumps, up
  with an attack gives the high attack, down crouches; d-pad, stick and
  keyboard each tested.
- No camera shake in any game: arenafps, coopplatformer, fighter, partypack,
  skyfighter and tuxracer rumble the player's pad on explosions, big hits and
  landings instead, with a Rumble On/Off setting where a game has settings.

## 0.3.0

All eight games on cartwheel-engine v0.21.1.

- Touch controls: a game's on-screen stick keeps a fixed home in the bottom
  left and steers from there instead of jumping to wherever the thumb lands,
  and it sizes with the screen (engine v0.21.0). No game needed a change.
- coopplatformer: its pools of water draw on every WebGPU device, including
  ones in WebGPU's compatibility mode (engine v0.21.1: a Water3D built while
  the camera was under its surface skipped its draws there).
- partypack: Raft Rush's canyon corners are closed; water no longer shows
  through the back walls.
- CI: a `v*` tag publishes the carts that the tagged commit's run on `main`
  already built, instead of building them again.

## 0.2.0

Two more games, from their own repositories, each one dual GL + WebGPU cart
like the rest (eight carts in all):

- skyfighter (Sky Fighter): an arcade jet combat game for one player, eight
  missions each over its own terrain (farmland balloons, an alpine valley, a
  desert canyon, an island, a city under a mothership, a snowbound fortress,
  the North Pole, oil rigs at dusk), guns, guided missiles, flares, an
  afterburner, crashes into Box3D pieces.
- tuxracer (Tux Racer): a work-in-progress reimplementation of the classic
  Tux Racer 0.61 on cartwheel-engine, the original courses, penguin, music and
  sounds converted from the GPL data, the sliding on Box3D, the look rebuilt
  on the engine's terrain, sky, shadows, particles and post effects.
  GPL-2.0-or-later (its own LICENSE and CREDITS).

CI builds and smoke-tests all eight carts; a game without a self-playing
`<game>_auto` cart smoke-tests its own cart.

## 0.1.0

The first release: six games built on cartwheel-engine v0.19.1, each as one
dual GL + WebGPU cart (`<game>.wasc`) that runs in any wasmcart host (the web
and Node player, wasmcart-native, RetroArch through wasmcart-libretro).

- arenafps: a first-person arena shooter for one to four players in split
  screen, with bots on a navigation mesh, three arenas and deathmatch, team
  deathmatch and co-op waves.
- brawler: a side-scrolling street brawler for one to four players on one
  shared screen, four stages with a boss each, ragdoll knockdowns.
- coopplatformer: a co-op platformer for one to four players on one shared
  screen through four regions to a volcano boss, with abilities and a map.
- fighter: a one-on-one fighting game with 2D rules and a 3D look, four
  fighters, three stages and a training mode with frame data.
- hordeshooter: a twin-stick shooter for one to four players holding a walled
  yard against an endless horde for twenty waves, with upgrades and power-ups.
- partypack: a party game for one to four players (CPUs fill empty seats):
  a board tournament over eleven 2D and 3D mini-games.
