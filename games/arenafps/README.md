# arenafps (working title)

![A blue squad firing toward Crossroads below the Farmlands windmill](../../docs/screenshots/arenafps.jpg)

A first-person arena shooter for one to four players on one screen (split screen, one pad per player), with
bots that find their way over a navigation mesh, jump pads, ledge jumps and drops from the roofs included
(the level tool writes the jumps and drops as navigation links; the pads add their own).

## Play

- Title -> join (each pad presses South to join) -> pick the arena, the mode, the number of bots, how good the bots are (easy, normal, veteran, hard; normal is for someone new to the game), aim assist on or off, rumble on or off and the rules -> Start or fire to play, the east face button back to the title. The screens show each control with the engine's button prompts, drawn for the device each player holds.
- Move: left stick. Sprint: click the left stick, forward only, and firing
  ends it. Look: right stick. Fire: right trigger or right shoulder (or the left mouse button). Jump: South: high enough
  for a 1.2 m ledge. Next / previous weapon: North / West. Grenade: left
  shoulder or left trigger (or the right mouse button): thrown in an arc, it bounces and goes off half a second after it lands (2.5 s at most); two
  at a spawn, one more with each ammo pickup, four at most. Bash: East: a blow with the stock, close up. In Battle, Back calls squads to the post the marker names.
- Jump pads (glowing discs with rising sparks) throw you up onto the roofs.
- Rules (a setup row, any mode): standard; instagib (everyone holds a rail with endless charge and one hit downs anyone; no pickups or power-ups); rockets only (endless rockets, the other weapons off the floor); low gravity (0.45 of the fall: higher, floatier jumps and grenades, jump pads land where they did); big heads (drawn only).
- Callouts and awards: a frag within 3 s of the last is a double, triple or multi frag; three or more without dying are counted on screen, and the feed calls a run of five or ten and the frag that ends one. The results name the longest run, the most grenade frags and the most bashes.
- Pause with Start in a match; on the setup and results panels Start confirms.
- Power-ups (deathmatch and team deathmatch): a plinth in the middle of each arena gets quad damage (three times the damage), haste (30 percent faster, a third quicker on the trigger) or regeneration (health back up to 150), in turn: the first 30 s in, then 60 s after the last was taken. Everyone is told when one is up; the holder has it for 20 s or until downed and glows its colour, and the next one and its seconds show over the plinth.
- When you are downed, your view turns to whoever downed you and follows them until you are back, with their name, the weapon, the distance and the health they had left.

Modes
- Deathmatch: everyone for themselves, first to 25 frags or the best score after eight minutes.
- Team deathmatch: red against blue, first team to 40.
- Battle (working name): two armies, reinforcement pools and command posts; see Battle below.
- Co-op waves: the players hold the arena against six waves of bots, with a shared pool of lives. A wave is bigger and tougher each time and bigger again for every extra player; between waves everyone heals a little and the rifle is topped up, and the next wave is counted down on screen. A seat nobody plays (a pad
  that joined and was put down: nothing touched on it for 20 seconds) sits out: once it is downed it does not come back
  on a shared life and its view says "press any button to come back in", and the next waves are sized for the people
  playing. Any press on that pad brings it back (for a life). `sw idle_lives 1` (every cart) spends lives on it and
  counts it as before, the control of `tests/arenafps-idle-seat.mjs`.

`tests/arenafps-newcomer.mjs` plays from power-on through a first deathmatch and back to the setup, acting only on what
the screen shows (an enemy in view, the red bar toward whoever hit you, the results' continue prompt), with a pause on the
way. `sw cues 0` (every cart) hides the bar, the red edges and the continue prompt: its control.

Feedback: the view never shakes, bobs or kicks; blasts (by how close), hits taken, big hits and frags dealt, hard landings and each rocket or rail shot are felt in your own pad instead (rumble, Rumble on the setup screen; nothing without motors). A hit throws the target back a moment, a red cross and a dry thwack on a hit, a white cross, the word HEAD and a bright ping on a head shot, a gold cross, the victim's name, your streak and a rising chime on a frag, the name of whoever downed you, a red bar on a ring around the crosshair points at whoever hit you, the edges pulse red when health is low, and a downed player sees a respawn countdown (about 2.5 s; two seconds of protection after you spawn).

Weapons (found on the map and kept until you die; you always have the rifle). Scatter guns come back 10 s after they
are taken, rockets, rails and armour on a timer you can read over the empty spot (20 to 30 s). The rifle's shots walk off the
crosshair in a fixed pattern over a long burst and settle back after it, and the crosshair opens with them (the view itself never moves): short bursts stay on target. Time to kill from full health with perfect aim (no armour): rifle 1.1 s (0.7 s with head shots), scatter gun 0.77 s at point blank, rocket 0.73 s (two hits), rail 0.77 s (two hits, one head shot).
- Pulse rifle: fast hitscan, low damage, a head shot does half again.
- Scatter gun: eleven pellets, deadly close up.
- Rocket: slow shot, big blast and knockback (you can launch yourself; your own blast hurts half as much).
- Rail: pierces every fighter on the line; two body hits or one head shot.

## Arenas

- Skyvault opens by default. Two observatories overlook a gorge. Climb the central causeway or take
  the lower routes through a flooded rock cut and a ribbed tunnel. Side stairs lead to the lookouts.
  Edit `levels/skyvault.lvl` directly. Run the native `arenafps_navcheck` with `NAVCHECK_ARENA=4`
  to check the 21 routes between the five posts and two lookouts.
- Foundry: an open core hall with a raised deck, open courts east and west, side halls north and south, spawn rooms on
  the diagonals and a corridor all round the outside; the roofs over all of it are the upper level.
- Courtyard: four houses of four rooms each round a plaza, streets between them and round the outside, bridges from roof
  to roof over the streets. Each roof has a louvered vent for cover. The stone cap is a flat landing surface.
  Look above a door to find a street exit. A red sun marks the northwest house, a blue crescent
  the northeast, a green quatrefoil the southwest and purple twin peaks the southeast.
  The wall tiles and ceiling lamps carry the same colours. Interior doorways have plain lintels.
  The striped awnings mark balconies outside the playable streets. Run the native
  `arenafps_navcheck` with `NAVCHECK_ARENA=1` for the ten routes between the plaza,
  north and south streets and both roof pickups.
- Terraces: a flooded pit with an island, ledges 1.2 m up its walls, tunnels under the terrace to a gallery and spawn
  rooms whose stairs come up through the terrace floor. From the island, the four galleries are
  numbered clockwise from 01 in the north. The louvred intakes have flat tops. The orange gauge
  marks are half a metre apart. Run the native `arenafps_navcheck` with `NAVCHECK_ARENA=2`
  to check the 21 routes between the island, all four galleries and the two roof pickups.
  For Courtyard and Terraces this tool also compares the background ground heights
  with the visible triangles beyond the walls. Use `NAVCHECK_GROUND_LIFT=0.12`
  to verify that a 12 cm gap fails the check.
- Farmlands (for Battle): open country about 240 m across, five command posts 60 to 90 m apart, dirt lanes with cover,
  ruined farms, low hills between the lanes and a field wall round the edge.
  The windmill rises above Quarry. Look for the twin grain bins above Relay and
  the drying shed with a chimney south of Depot. Twelve rock outcrops break up
  the bank behind the wall. The background actors use the same footprints as
  the scenery generator to avoid the rocks and farms. Run `tests/arenafps-map-switch.mjs`
  through the GPU suite on both renderers to check that all four groups can
  still find ground on both visits to Farmlands.

### Driving

Choose a vehicle by walking up to it. All three have two seats.

| Vehicle | Handling | Where to find it |
| --- | --- | --- |
| Rally buggy | Short wheelbase, quick acceleration and tight turns | One near the middle of Farmlands, two in Courtyard and two in Foundry |
| Long-bed pickup | Balanced acceleration and steering | One at each end of Farmlands |
| Utility truck | Heavy chassis, more tire grip and slower steering | Two on the flanks of Farmlands and two in Courtyard |

The buggy has an open cage and a half windshield. Look for the utility truck's
roof rack and side lockers. Speed limits are lower on the two compact maps.

Click the right stick to get in. Push the left stick forward to
accelerate, back to brake and reverse, and sideways to steer. Hold South to brake.
Use the right stick to look around. Click it again to get out by a clear door.
If no exit is clear, move away from the obstruction and try again.

The driver sits up front. To ride on the rear platform, a second player can click the
right stick beside a slow or stopped vehicle to join. In team modes the seats
are reserved for teammates. In free-for-all two players can share a ride.
The gunner aims the bed-mounted heavy pulse gun with the right stick and fires with the right
trigger or right shoulder button. Click the right stick to leave either seat.
If the driver leaves first, the gunner can press North to take the wheel.

Drivers can press North to toggle a CPU gunner when the second seat is empty.
The CPU takes the rear position and earns points for the driver. A human joining
takes priority and switches off the CPU. The driver can turn it back on after
the passenger leaves. Split-screen players can also drive separate vehicles.

The truck body, shared wheels, seats and steering wheel are adapted from Daniel Zhabotinsky’s
[Conquer ’89 Pickup](https://sketchfab.com/3d-models/conquer-89-pickup-low-poly-model-6c48c94be8974dc7a5932f697c0ba68f)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adapted
GLB ships in the repository. To rebuild it, use Python 3 with NumPy and Pillow
and run `python3 tools/import-pickup.py /path/to/source.glb` from this directory.
The script lists the source URL and verifies the download before conversion.
It also runs `tools/vehicle_bodies.py` to build the buggy and service body
in the same GLB. Chassis settings for each type are in `src/game.h` (`ROAD`).

The vehicles use Cartwheel’s four-wheel suspension and tire physics. Parked vehicles
stop simulating when they settle. The navigation mesh uses their starting positions.
Regular match bots stay on foot and the skiffs on Terraces remain scenery.

Run the controller test after building `arenafps_auto` with
`node deps/cartwheel-engine/tools/with-gpu-suite.mjs driving node tests/arenafps-driving.mjs`.

### Bridge crane

The Foundry crane marks the north side of the central deck. Its trolley
crosses the span in nine seconds and pauses for one second at each end.
The hook and winding drum move with the carriage above the play area.
The crane is scenery and does not change navigation or collision.

Check the pulley and carriage against the fixed span on both renderers.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs hoist node tests/arenafps-hoist.mjs
```

### Roof cooling units and bay numbers

Foundry’s four piers carry clockwise bay numbers from 01 in the northwest to 04 in the southwest. Read the same number from the raised deck or the side court. The eight rooftop cooling units keep the original 2.4 × 1.6 × 2.4 m cover boxes. Their fans share one animated mesh and use the match clock, as do the sixteen extractors on Terraces.

Check both orientations after switching from Terraces to Foundry. The fixed surfaces beside the rotors should stay still.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs extractors node tests/arenafps-extractors.mjs
```

### Cable cars

Skyvault’s two cable cars run in opposite directions outside the playable area.
Each cabin uses one mesh pivoted at the cables. The cars cross in 20 seconds
and stop for two seconds at either end. The match clock drives both cars.

Use `ONLY='^v-'` with `tools/sky-shots.sh` to review the outdoor views.
To check the tower braces against the sky and the exposed rock beneath the
tree line, run this from the repository root after building native `arenafps_auto`.

```sh
ONLY='^v-(terminal|gorge)$' FRAMES=12 node deps/cartwheel-engine/tools/with-gpu-suite.mjs skyvault bash games/arenafps/tools/sky-shots.sh out/skyvault
```

After building the autopilot cart, run the motion and reload test from the repository root.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs cabins node tests/arenafps-cabins.mjs
```

Farmlands uses the same local frames for the cast concrete walls and their
markings. After editing the layout in `tools/battle-map.mjs`, regenerate
the levels and check both the raised lifting eyes and the foot of the wall.
At Depot, check the flag above the bolted socket as it changes hands.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs posts node games/arenafps/tools/battle-shots.mjs gl webgpu --only crossroads-cast,crossroads-ring,depot-post --env ARENA_MODE=3
```

The Farmlands windmill shares the timber material with the farm buildings.
Its four sails turn as one mesh every ten seconds. Check a complete turn and
a map reload on GL and WebGPU, then review the ridge from ground level.
From the overview, check that the opposite hillside fills the gap between
the two tree lines and the clouds clear the hilltops.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs mill node tests/arenafps-mill.mjs
node deps/cartwheel-engine/tools/with-gpu-suite.mjs ridge node games/arenafps/tools/battle-shots.mjs gl --only quarry-mill,relay-barn,depot-shed,orchard,crossroads-ridge,overview
```

The Terraces deck uses staggered slate. A single dampness field darkens the
stone, smooths the grain in puddles and brings out the wall lamps in patches.
It occupies the existing floor draw. The roof accents in other arenas still
use dry slate. Check both renderers from the south walkway at 1080p and inspect
the frames in `out/arena-slate`. The foreground should retain the grain without
a bright grid, and the lamps should catch the wet areas below the stairs.
The same replay looks down the return corridor. Check that the north windows
have uninterrupted panes and both arrows at Bay 03 point into the tunnel.
The signs match the numbers at the basin, clockwise from 01 in the north.

```sh
node deps/cartwheel-engine/tools/with-gpu-suite.mjs slate node tests/arenafps-slate.mjs
```

For the CSG arenas, tools/make-levels.mjs writes levels/*.cwscene (CSG shapes), bakes them with the engine's cwcsg
tool into levels/*.cwcsg and checks their flow (loops, dead ends, how far spawns are from the power items).

The HUD shows the time left and the frag leader, and enemies carry a rim of their side's colour that you can read at
30 m (deathmatch: everyone is red); a fighter under spawn protection shimmers pale blue.

Aim assist (on by default, for pads): the view slows a little over an enemy, drifts gently toward one close to the crosshair while you aim or move, and a shot that only just misses an enemy in clear sight bends onto the edge of the body. Never through a wall, never a snap.

Bots notice a new enemy inside a view cone (all round on hard), or when hit or when a shot goes off within 30 m; they take a moment to react. The levels are tuned against a scripted pad player (`tools/human-matches.mjs`, reaction time and noisy stick aim through the game's own look curve): a casual player wins or nearly wins most matches on normal, a skilled one is pushed on hard.

## Battle

Battle (a working name) is the big mode: the players' side (blue) against a bot army (red). It plays on any arena and
is built for Farmlands.

- On the field: up to 16 soldiers a side with one player, 12 with two, 8 with three or four. Low graphics takes three
  quarters of that and Very Low half, so the graphics preset sets the count.
- Reinforcements: each side has a pool (100, 150, 200 or 300 on the setup's second row; 200 by default) that counts
  the respawns left. A point goes each time a soldier comes back onto the field, never when one dies, and the opening
  wave is free.
- The last stand: at 0 nobody of that side respawns. The soldiers still standing fight on, the HUD block reads
  "LAST STAND: 3 left" with a pip a soldier, and the side loses only when its last soldier is down. Bots of a side in
  its last stand regroup at a post they hold and never run; the other side hunts them down.
- Taking over: if you are downed while your side has no reinforcements, you take over the nearest teammate bot (one
  hit in the last second counts as 15 m further). While you are down the panel shows who and their health, and the
  shoulders pick another. The view rises off your body and moves to the new soldier's eyes over 0.8 s, turning no
  faster than 3.6 rad/s, with no cut; the soldier keeps fighting until you arrive, then has 2 s of spawn guard, ended
  by its first shot. With no bot left you watch a teammate ("OUT: watching ..."), the shoulders change who.
- Command posts: Foundry, Courtyard and Terraces have three (a home post a side, which cannot be taken, and one in the
  middle). Skyvault and Farmlands each have five authored posts. Stand in a post's ring with no enemy in it to take it: a held
  post goes neutral first, then it is yours; two soldiers take it half again as fast, three or more twice as fast.
  Watch the flag rise and take on your team colour as the post changes hands. On Farmlands the
  taller masts keep the cloth above the players in the ring.
- Respawning: at a post your side holds, the one nearest the fight by default (the d-pad picks another while you are
  down); never at a capture post with an enemy in its ring or within 20 m. On Farmlands soldiers come back at the
  level's spawn points round the post.
- Bleed: a side loses a point every 3 s while the other holds more than half the posts. Holding every post for 20 s
  empties the other side's pool and starts its last stand.
- Reveal: a side in its last stand with 3 or fewer left is shown to the other side every 10 s, a soft pulse where each
  one was (it swells and fades).
- Calling squads: the marker on the post to take or defend offers the call (Back): your
  squad and the next one go there for 30 s ("SQUADS TO THE CROSSROADS"), and your own squad follows you on the way.
- Squads: each side has a commander that every 2 s sends its squads of four to the posts worth taking or defending
  (one of its own with an enemy in it first, then neutral ones, then the enemy's), two squads to the first. Members
  follow their leader in a loose wedge until it nears the post. With every post held, squads hold them and every third
  squad presses on the enemy's home.
- Difficulty: the setup's bot level is the enemy army's; your side's bots fight a third of the way to the next level
  up, so on normal a newcomer's side wins most battles.
- Time: after 20 minutes the side with more reinforcements plus soldiers alive wins.
- The HUD shows both sides' reinforcements and soldiers alive (an arrow by a side that is bleeding), the posts under
  the clock, and a marker on the post to take, hold or defend, with its distance; past the walls a background battle
  thins as a side loses.
- Tests: `tests/arenafps-laststand.mjs` (control `sw count_rule reference`: the count taken at each death, a side
  losing at 0 with soldiers still standing), `tests/arenafps-takeover.mjs` (control `sw takeover 0`) and `tests/arenafps-battle-newcomer.mjs` (a scripted newcomer led by the marker and the call wins 14 of 20 on Easy; control `sw cues 0`). The debug command `battle` sets pools and the field.

## How it is made (the look)

- Fighters are one skinned mesh and one material (three 256 × 256 maps for colour, surface finish and glow) on a 65 bone humanoid skeleton, moving on
  captured motion: the CC0 Universal Animation Library's walk, sprint, jumps, hits, throw and fall, turned and mirrored
  into eight directions of locomotion, a left handed grenade throw and hits from every side, with the arms solved onto a
  shouldered rifle (`tools/fetch-anims.sh`, `tools/blender/anims.py`), retargeted onto each soldier when the cart is
  packed (`models/soldier_*.glb.cwimport`, planted feet). `src/soldier.c` plays them through an AnimationTree: a 2D
  blend space of locomotion at the clips' own ground speeds, the arms on the rifle layered over the legs (it runs and
  shoots at once), one-shots for the recoil, the jump and landing, the reload (a weapon change), the bash, the throw and
  the hits by direction; the spine, chest and head turn the rifle onto the aim line, the feet are placed on stairs and
  ramps, and the dead fall as ragdolls. Animation detail falls with distance (update rate, feet, aim, fingers, shadows,
  mesh LODs). Damped springs carry torso motion through changes of direction and add follow-through on landing.
  Fabric bends across the hip, knee and elbow joints. The plates stay rigid. The forefoot and heel have separate
  soles so the toe can flex at push-off. `tests/arenafps-motion.mjs` measures movement from the bones.
- The Foundry has vented panels and steel frames under the covered walkways. Courtyard pairs a warmer limestone
  pavement with shuttered houses, flowering window boxes and cypresses on the hills beyond the rooftops.
  At load time, Courtyard projects the village and orchards along the morning sun and bakes
  their shadows into the hillside colours. The houses, iron balconies and tree crowns share
  the skyline draw. Courtyard and Skyvault trace sunlight across their distant ridges and
  sample rock strata in world space. In Courtyard the rock normals fade out below the cliffs
  to keep the plaster and foliage smooth. Check the ridge and village at 1920 × 1080 with
  `node deps/cartwheel-engine/tools/with-gpu-suite.mjs village node tests/arenafps-courtyard.mjs`.
  Skyvault samples each mountain texel on the same triangle split used by the renderer.
  The snow mask blends the slope of that face with its smoothed normal so the snow
  settles on ledges and leaves the cliffs exposed. The texture builder caches both
  face slopes for one ring of cells at a time. The causeway ends use a lower central
  shelf to keep the cable cars in view. The rock and sedge meshes are decorative.
  Mist collects on the gorge floor and between ridges, leaving the inner shelves clearer.
  Firs take root on triangles whose face normals have an up component of at least 0.65.
  The apparent height of a tree from the causeway determines whether it gets three, four
  or six tiers of branches. The largest silhouettes also get a raised centre.
  The Terraces have glazed galleries and amber markers around the island. Farmlands scatters grass directly
  on its field triangles and places windbreaks beyond the field wall. A separate mesh extends all 896 boundary
  samples to a wooded ridge and distant hills. It reuses the grass material and leaves collision and navigation
  unchanged. Farmlands sets the camera far plane to 570 m. Loading any other map restores 220 m.
- The four weapons are first person models with gloved hands that sway, bob, kick and drop in when drawn; arena props
  (crates, barrels, barriers, columns, planters, pipes, vents, floodlights) are merged into the level meshes per material.
  They and the soldiers' kit are modelled by the Blender scripts in `tools/blender/` (`soldier.py`, `weapons.py`,
  `props.py`: headless Blender 5) and shipped as glTF in `models/`.
- Each arena has its own light design: a sun with cascaded shadows, coloured accent and floodlight lights, height fog with
  light shafts, a colour grade (`tools/make-luts.mjs`), bloom, ambient occlusion and reflections.
- Rocket blasts use the engine's explosion tools: a shockwave ring and heat haze that bend the picture, fire, smoke, embers and
  stone chunks. Bullet holes and scorch marks are mesh decals that stick to the wall or floor they hit.
- In the autopilot build `ARENA_T_sun=2.5 ARENA_T_ev=-0.3 ...` (sun, sky, ambient, fog, ev, bloom, tod, shafts, ssr, grade)
  tries other light values without a rebuild.

## Build

See the repository README: `scripts/fetch-deps.sh`, then `scripts/build.sh`.
`arenafps_auto` is the same game with the bots playing every seat (ARENA_ID, ARENA_MODE, ARENA_BOTS,
ARENA_PLAYERS choose the match): the tests and benchmarks run it.
`tests/arenafps-split-bench.mjs` measures the cost of one to four views. Split screen draws every view in one pass: each player's gun is on a layer only that player's camera draws, and each body says which views draw it (not its own player's, not one whose camera it is right up against). `tests/arenafps-onepass.mjs` holds the one pass on every arena at two and four players against the old per-view hook's picture (`sw view_hook 1`), and `tests/arenafps-onepass-timing.mjs` times the two. `tools/playtest-human.mjs` plays the scripted human through romdev's pad on the cart.
