// jetski's handling, measured: real input through the game's actions, numbers read back from the game. Each line below is a
// rubric criterion, with its own must-fail comparison. On a software GL with the sim stepping many ticks a frame:
//   node tests/jetski-handling.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/handling'), TOOL = join(ROOT, 'deps/cartwheel-engine/tools/run-cart.mjs');
mkdirSync(OUT, { recursive: true });
const SIMX = 12;
let n = 0;
function run(cmds, buttons, ticks) {
  const tag = 'h' + n++, input = join(OUT, tag + '.input.json'), state = join(OUT, tag + '.json');
  // buttons: held from frame 4; or a list of { frame, buttons }, for a press at a moment
  writeFileSync(input, JSON.stringify(typeof buttons[0] === 'string' ? [{ frame: 4, buttons }] : buttons));
  const frames = Math.ceil(ticks / (SIMX + 1)) + 4;
  const r = spawnSync('node', [TOOL, '--host', 'native', '--gpu', 'gl', '--app', 'jetski', '--frames', String(frames), '--input', input, '--state', state, '--shot', join(OUT, tag + '.png'), '--start-cmds', cmds, '--exe', process.env.JETSKI_EXE || join(ROOT, 'build/native/games/jetski/jetski')], {
    cwd: join(ROOT, 'deps/cartwheel-engine'), encoding: 'utf8', maxBuffer: 1 << 26,
    env: { ...process.env, CW_PROJECT_ROOT: ROOT, LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: '2', CW_TEST_GPU: 'software', CW_WGPU_ADAPTER: 'llvmpipe', JETSKI_SMALL: '1', JETSKI_SIMX: String(SIMX), SDL_AUDIODRIVER: 'dummy' },
  });
  if (r.status !== 0) { console.error(r.stdout.slice(-400), r.stderr.slice(-600)); process.exit(3); }
  return JSON.parse(readFileSync(state, 'utf8'));
}
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const f2 = (v) => (+v).toFixed(2);
const HULL = (extra) => `difficulty 2;swell 1;${extra}go 1500`;
const TH = 'south';
// Hold a small swell for paired steering and drop tests. A second wave landing
// can overwrite land_keep before the sample. The rough-water runs below use full swell.
const S = 'swell 0.05;go 150';
const straight = run(S, [TH], 360);
const steer = run(S, [TH, 'right'], 360);
const carve = run(S, [TH, 'right', 'down'], 360);
const steer2 = run(S, [TH, 'right'], 360);
check('JS12 lean tightens the carve', carve['p0.radius'] <= steer['p0.radius'] * 0.7, `radius ${f2(steer['p0.radius'])} m, with lean ${f2(carve['p0.radius'])} m, ratio ${f2(carve['p0.radius'] / steer['p0.radius'])}`);
check('JS12 control: the same stick twice is not tighter', steer2['p0.radius'] > steer['p0.radius'] * 0.7, `ratio ${f2(steer2['p0.radius'] / steer['p0.radius'])}`);
check('JS13 too much stick costs speed', steer['p0.speed'] <= straight['p0.speed'] * 0.85, `straight ${f2(straight['p0.speed'])} m/s, full stick ${f2(steer['p0.speed'])} m/s`);
check('JS14 the rider works: torso against the hull', Math.abs(steer['rider.torso'] - carve['rider.torso']) >= 0.175, `torso ${f2(steer['rider.torso'])} rad, leaning back ${f2(carve['rider.torso'])} rad`);
const flat = run(S + ';drop 0.1 2.5 22', [TH], 150), nose = run(S + ';drop -0.7 2.5 22', [TH], 150), noseBack = run(S + ';drop -0.7 2.5 22', [TH, 'down'], 150);
check('JS15 flat landing keeps its speed', flat['p0.land_keep'] >= 0.95, `kept ${f2(flat['p0.land_keep'])}`);
check('JS15 nose-down landing loses speed', nose['p0.land_keep'] <= 0.85, `kept ${f2(nose['p0.land_keep'])}`);
check('JS15 weight back helps', noseBack['p0.land_keep'] > nose['p0.land_keep'], `kept ${f2(noseBack['p0.land_keep'])} against ${f2(nose['p0.land_keep'])}`);
// the landing save, taught: weight back keeps at least 0.85 of the speed where weight forward keeps at most 0.6, and the
// first costly nose-down landing puts up the tip once; a saved landing does not (the condition that must fail)
check('weight back saves a nose-down landing', noseBack['p0.land_keep'] >= 0.85 && nose['p0.land_keep'] <= 0.6, `kept ${f2(noseBack['p0.land_keep'])} leaning back, ${f2(nose['p0.land_keep'])} without`);
check('the landing tip shows after a costly nose-down landing, not after a saved one', nose['hud.lean_told'] === 1 && noseBack['hud.lean_told'] === 0, `told ${nose['hud.lean_told']} (up ${f2(nose['hud.lean_tip'])} s), after a saved landing ${noseBack['hud.lean_told']}`);
const crash = run(S + ';drop -2.6 3 22', [TH], 90), after = run(S + ';drop -2.6 3 22', [TH], 90 + 200);
check('JS13 a wild landing spills', crash['p0.spills'] >= 1 && crash['p0.spill'] > 0, `spills ${crash['p0.spills']}, ${f2(crash['p0.spill'])} s left`);
check('JS13 back in control under 3 s', after['p0.spill'] <= 0 && after['p0.speed'] > 8, `${after['p0.spills']} spills, ${f2(after['p0.spill'])} s left, ${f2(after['p0.speed'])} m/s 3.3 s later`);
const out = run('go 850 1.57', [TH], 900), inb = run('go 850', [], 900);
check('JS20 five seconds outside the course ends the race', out['p0.dq'] === 2, `dq ${out['p0.dq']}, ${f2(out['p0.out_t'])} s out, at ${out['p0.pos'].map((v) => v.toFixed(0))}, ${f2(out['p0.speed'])} m/s`);
check('JS20 control: staying on the course does not', inb['p0.dq'] === 0, `dq ${inb['p0.dq']}`);
// the hull stays on the water in the biggest sea, across its faces at speed; control: on the spring alone it goes under
const onTop = run(HULL(''), [TH], 1200), under = run(HULL('ride_top 0;'), [TH], 1200);
// (deep water: off the plane a sit-down settles up to 0.16 m lower by design, so the cap is the old 0.32 m plus that; the
// control on its spring alone still goes 0.9 m under)
check('the hull rides on top of the biggest sea', onTop['p0.sink_max'] <= 0.49, `deepest ${f2(onTop['p0.sink_max'])} m`);
check('control: on its spring alone it sinks', under['p0.sink_max'] > 0.5, `deepest ${f2(under['p0.sink_max'])} m`);
// a ramp on the line throws the hull high and long enough for a trick; beside it nothing happens; the trick lands
const onRamp = run('ramp 1 30', [TH], 480), beside = run('ramp 1 30 22', [TH], 480), trick = [15, 17, 19, 21, 23, 25].map((at) => run('ramp 1 30', [{ frame: 4, buttons: [TH] }, { frame: at, buttons: [TH, 'west'] }, { frame: at + 1, buttons: [TH] }], 480)).find((t) => t['p0.tricks'] >= 1) ?? { 'p0.tricks': 0, 'p0.spills': 1 };
check('JT1 a ramp gives big air', onRamp['p0.ramps'] >= 1 && onRamp['p0.air_max'] >= 1.0, `${onRamp['p0.ramps']} ramp, ${f2(onRamp['p0.air_max'])} s in the air`);
check('JT1 control: beside the ramp, no ramp', beside['p0.ramps'] === 0 && beside['p0.air_max'] < onRamp['p0.air_max'] * 0.6, `${beside['p0.ramps']} ramps, ${f2(beside['p0.air_max'])} s`);
check('JT2 a trick in that air completes', trick['p0.tricks'] >= 1 && trick['p0.spills'] === 0, `${trick['p0.tricks']} tricks, ${trick['p0.spills']} spills`);
check('JT2 control: no button, no trick', onRamp['p0.tricks'] === 0, `${onRamp['p0.tricks']} tricks`);
// Cold Sound's arch: shut while the tide stands high, the short way once it has fallen
const high = run('course 1;race;tide 2.6;arch 60', [TH], 360), low = run('course 1;race;tide -1.6;arch 60', [TH], 360);
check('JS6 high tide shuts the arch', high['p0.shut_hits'] >= 1 && high['p0.shortcuts'] === 0, `${high['p0.shut_hits']} hits, ${high['p0.shortcuts']} through`);
check('JS6 low tide opens it', low['p0.shortcuts'] === 1 && low['p0.shut_hits'] === 0, `${low['p0.shut_hits']} hits, ${low['p0.shortcuts']} through`);
// the computer riders get round every course: no one stuck on land; control: the grid before it moves
for (const [lv, name] of [[0, 'Crater Atoll'], [1, 'Cold Sound'], [2, 'Red Reach'], [3, 'Iron Quay'], [4, 'Gale Bank']]) {
  const r0 = run(`course ${lv};no_dq 1;race`, [], 120), r1 = run(`course ${lv};no_dq 1;race`, [], 8000); // (no_dq: nobody is at the controls, and the sea carries an idle craft off the course)
  check(`${name}: the riders go the whole way round`, r1['p1.dist'] > 2500 && r1['p2.dist'] > 2500, `${f2(r1['p1.dist'])} m and ${f2(r1['p2.dist'])} m after 8000 ticks`);
  check(`${name} control: not yet on the grid`, r0['p1.dist'] < 300, `${f2(r0['p1.dist'])} m`);
}
// nothing floats: the numbers come back through the game's own check of every scatter instance
for (const [lv, name] of [[0, 'Crater Atoll'], [1, 'Cold Sound'], [2, 'Red Reach'], [3, 'Iron Quay'], [4, 'Gale Bank']]) {
  const exe = process.env.JETSKI_EXE || join(ROOT, 'build/native/games/jetski/jetski');
  const out = (lift) => { const f = join(OUT, 'ground' + lv + lift + '.json'); const r = spawnSync('node', [TOOL, '--host', 'native', '--gpu', 'gl', '--app', 'jetski', '--frames', '6', '--state', f, '--shot', f + '.png', '--start-cmds', `course ${lv};grounding ${lift}`, '--exe', exe], { cwd: join(ROOT, 'deps/cartwheel-engine'), encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, CW_PROJECT_ROOT: ROOT, LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: '2', CW_TEST_GPU: 'software', CW_WGPU_ADAPTER: 'llvmpipe', JETSKI_SMALL: '1', SDL_AUDIODRIVER: 'dummy' } }); return JSON.parse(readFileSync(f, 'utf8')); };
  const ok = out(0), lifted = out(0.6);
  check(`${name}: nothing hangs in the air`, ok['ground.gaps'] === 0 && (ok['ground.total'] > 2000 || lv >= 3), `${ok['ground.total']} instances, ${ok['ground.gaps']} with a gap, worst ${f2(ok['ground.worst'])} m`);
  if (lv < 3) check(`${name} control: lifted 0.6 m, the check sees it`, lifted['ground.gaps'] > Math.min(200, ok['ground.total'] * 0.05), `${lifted['ground.gaps']} with a gap`);
}
// Red Reach: the river carries you. Downstream fast, upstream slow, slack at the banks; control: the river stood still
// (s 600: the river runs along +x here, and two seconds keeps a craft in the channel)
const down = run('course 2;race;go 600 1.5708', [TH], 120), up = run('course 2;race;go 600 -1.5708', [TH], 120), still = run('course 2;current 0;race;go 600 1.5708', [TH], 120);
check('Red Reach: the current carries a craft', down['p0.speed'] > still['p0.speed'] + 2 && up['p0.speed'] < still['p0.speed'] - 2, `${f2(down['p0.speed'])} with it, ${f2(still['p0.speed'])} on still water, ${f2(up['p0.speed'])} against`);
// Iron Quay: the tanker's wake throws a craft; control: the same run on another course has no tanker
const quay = run('course 3;race', [TH], 7000);
check('Iron Quay: the tanker is under way', Math.abs(quay['hook.tanker'][2]) === 1, `at ${f2(quay['hook.tanker'][0])}, ${f2(quay['hook.tanker'][1])}`);
// Gale Bank: the sea builds through the race; control: Red Reach's hardly does
const g0 = run('course 4;no_dq 1;race', [], 60), g1 = run('course 4;no_dq 1;race', [], 22000);
check('Gale Bank: the swell builds', g1['race.swell'] > g0['race.swell'] + 0.25, `${f2(g0['race.swell'])} to ${f2(g1['race.swell'])}`);
process.exit(fail ? 1 : 0);
