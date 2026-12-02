// From the press of Start on the join screen to play the picture keeps moving: no frame over the target, per game, on the
// cart through romdev with real pad input. Every frame is timed on its own inside romdev (frame({op:'timing'}) with
// series: the wall time of each frame, the GPU's work on it included), with no state read inside the window; the
// median of 3 loads per frame index, so one stall on a shared machine does not decide it. Each load is a few ranged
// requests: the load's frames in 20-frame spans until cw.tick moves, then one span from there through both presses of
// Start to 60 frames after the second.
//
//   node tests/start-press-frames.mjs [game ...] [--gpu gl|webgpu] [--target ms]
//
// Control that must fail: the same meter over the load's own first frames must see a frame over the target. A meter
// that reports nothing there could not see a stall after the press either.
import { romdev } from './lib/romdev.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const gpu = opt('--gpu', 'gl'), target = +opt('--target', 100);
const games = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const rd = romdev({ session: `start-press-${process.pid}` });
/* frames timed one by one in one request, starting with the pad empty; `input` is romdev's 'frame:buttons:hold' list */
const timed = (frames, fields, input) => rd.tool('frame', { op: 'timing', frames, window: frames, series: true, debugFields: fields, ...(input ? { input } : {}) });
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const SPAN = 20, IDLE = 20, PLAY = 60;
let failed = 0;
for (const g of games.length ? games : ['hordeshooter', 'brawler']) {
  const runs = [], load = [];
  for (let r = 0; r < 3; r++) {
    await rd.load(join(ROOT, 'build/cart-wgpu/carts', `${g}.wasc`), gpu);
    /* the load's frames until cw.tick moves (at most 5000), the longest of them; spans of 20 so the frames run past
       the one where it moved are fewer than the 20 idle frames that follow it */
    let longest = 0, over = 0, n = 0;
    if (!(+(await rd.read('cw.tick')) > 0)) {
      for (; n < 5000;) {
        const t = await timed(SPAN, ['cw.tick']);
        const ticks = t.series.fields['cw.tick'], wall = t.series.wallMs;
        const i = ticks.findIndex((v) => v > 0);
        const upto = i < 0 ? wall.length : i + 1;
        longest = Math.max(longest, ...wall.slice(0, upto));
        n += upto;
        if (i >= 0) { over = wall.length - upto; break; }
      }
    }
    load.push(longest);
    /* the idle frames left, Start for 2 frames (the join screen), 20 frames, Start for 2 frames, 60 frames timed */
    const a = IDLE - over, press = a + 2 + IDLE;
    const t = await timed(press + PLAY, ['shell.screen'], `${a}:start:2,${press}:start:2`);
    const screen = t.series.fields['shell.screen'];
    if (screen[press - 1] !== 2) throw new Error(`${g}: Start on the title did not open the join screen`);
    if (screen[screen.length - 1] !== 3) throw new Error(`${g}: Start on the join screen did not reach play (screen ${screen[screen.length - 1]})`);
    runs.push(t.series.wallMs.slice(press));
    await rd.tool('host', { op: 'shutdown' });
  }
  const m = runs[0].map((_, i) => median(runs.map((a) => a[i])));
  const worst = Math.max(...m);
  const ok = worst <= target;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${g} ${gpu}: longest frame from the press to play ${worst.toFixed(0)} ms (target ${target}), first frames ${m.slice(0, 5).map((v) => v.toFixed(0)).join(' ')}`);
  if (!ok) failed++;
  if (median(load) <= target) { console.log(`CONTROL PASSED ${g} ${gpu}: the load's own frames peaked at ${median(load).toFixed(0)} ms, so the meter saw no stall where one must be`); failed++; }
  else console.log(`control failed as it must: the load's longest frame ${median(load).toFixed(0)} ms is over ${target}`);
}
process.exit(failed ? 1 : 0);
