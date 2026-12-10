// jetski's Graphics page opens without changing the quality on a slow machine: the cart through romdev (GL) at 30 frames
// a second (two fixed ticks a frame, a weak machine's), down to the Graphics row and A. The page is open and the preset is
// still High (a deterministic run starts there). Control: the native build at 30 frames a second with sw gfx_open_press 1
// (the game drives the page in the frame that opened it, as 0.58.2 did) and the engine's CW_TEST_QUALITY_MENU_OPEN_PRESS=1
// (its page reads the press that opened it, as before engine v0.125.0; a cart never reads it, so the control is native):
// the press that opened it moves High to Ultra.
//   node tests/jetski-graphics-open.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'out/graphics-open'), TOOL = join(ROOT, 'deps/cartwheel-engine/tools/run-cart.mjs');
mkdirSync(OUT, { recursive: true });
const P_GRAPHICS = 4, HIGH = 3, ULTRA = 4;

/** the main menu's Graphics row (ten downs) and A, each tapped for 2 frames at 30 frames a second */
function run(tag, cmds, host = 'romdev', env = {}) {
  const input = join(OUT, tag + '.input.json'), state = join(OUT, tag + '.json');
  const script = [];
  let f = 20;
  for (const b of [...Array(10).fill('down'), 'south']) {
    script.push({ frame: f, buttons: [b] }, { frame: f + 2, buttons: [] });
    f += 4;
  }
  writeFileSync(input, JSON.stringify(script));
  const r = spawnSync('node', [TOOL, '--host', host, '--gpu', 'gl', '--app', 'jetski', '--frame-hz', '30', '--frames', String(f + 6), '--input', input,
    '--state', state, ...(cmds ? ['--start-cmds', cmds] : [])], {
    cwd: join(ROOT, 'deps/cartwheel-engine'), encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, CW_PROJECT_ROOT: ROOT, ...env },
  });
  if (r.status !== 0) { console.error(r.stdout.slice(-400), r.stderr.slice(-600)); process.exit(3); }
  return JSON.parse(readFileSync(state, 'utf8'));
}
let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); if (!ok) fail++; };
const s = run('open');
check('A on Graphics opens the page and leaves High at 30 frames a second', s['menu.page'] === P_GRAPHICS && s['cw.quality'] === HIGH,
  `page ${s['menu.page']}, quality ${s['cw.quality']}`);
const c = run('control', 'sw gfx_open_press 1', 'native', { CW_TEST_QUALITY_MENU_OPEN_PRESS: '1' });
check('control (native, the game\'s and the engine\'s old page): the page driven in the frame that opened it moves High to Ultra', c['menu.page'] === P_GRAPHICS && c['cw.quality'] === ULTRA,
  `page ${c['menu.page']}, quality ${c['cw.quality']}`);
rmSync(OUT, { recursive: true, force: true });
console.log(fail ? `jetski-graphics-open: ${fail} failed` : 'jetski-graphics-open: ok');
process.exit(fail ? 1 : 0);
