// The games bind and name no keys: every wasmcart host maps the keyboard to pad 0 with its own keymap (the same on every
// host), so a game reads the pad and its prompts draw the pad's buttons. Fails on a `key:` binding (an input.cfg, a
// project.cwproj input map, a binding string in C) and on a key named in text a player reads (Space, Esc, Enter, WASD,
// "arrow keys", "keyboard", {key:...} markup). Log, debug and environment strings are left out; a line that really
// means it carries `keys-ok: <reason>`.
// Control: the fixture tests/no-game-keys/bad must report exactly its lines marked FLAG and its binding lines.
//   node tests/no-game-keys.mjs [dir ...]      (default: games)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'deps', 'build', 'out', '.git', 'third_party', 'references', 'tools']);
const NAME = /\{key:|\b(?:Esc|Escape|Enter|Space|Spacebar|Shift|Ctrl|Backspace|WASD)\b|\barrow keys\b|\bkeyboard\b/;
const LOG = /\b(?:cw_(?:error|warn|info|log|fatal|debug_\w+)|CW_(?:ASSERT|FATAL)|fprintf|getenv|cw_reply_\w+|cw_test_env|printf)\s*\(/;

function cStrings(line) {
  const out = [];
  const code = line.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '');
  for (const m of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) out.push(m[1]);
  return out;
}
function scan(file, rel) {
  const found = [];
  const lines = readFileSync(file, 'utf8').split('\n');
  const ok = (i) => lines[i].includes('keys-ok') || (i > 0 && lines[i - 1].includes('keys-ok'));
  if (/input\.cfg$|\.cwproj$/.test(file)) {
    lines.forEach((l, i) => {
      if (/^\s*#/.test(l) || ok(i)) return;
      if (/\bkey:/.test(l)) found.push(`${rel}:${i + 1}: a key binding (the host maps the keyboard to pad 0): ${l.trim()}`);
    });
  } else if (/\.(c|h|inc|cwscene|cwtr)$/.test(file)) {
    let inComment = false;
    lines.forEach((l, i) => {
      const startsIn = inComment;
      const opens = l.lastIndexOf('/*'), closes = l.lastIndexOf('*/');
      if (opens > closes) inComment = true; else if (closes > opens) inComment = false;
      if (startsIn && !l.includes('*/')) return;
      if (ok(i) || LOG.test(l)) return;
      for (const s of cStrings(l)) {
        if (/(?:^|[\s,"])key:/.test(s)) { found.push(`${rel}:${i + 1}: a key binding: "${s}"`); break; }
        if (NAME.test(s)) { found.push(`${rel}:${i + 1}: a key named to the player: "${s.length > 90 ? s.slice(0, 87) + '...' : s}"`); break; }
      }
    });
  }
  return found;
}
function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(...scan(p, relative(ROOT, p)));
  }
  return out;
}

// the control: the fixture reports exactly its FLAG lines and its binding lines
const BAD = join(ROOT, 'tests', 'no-game-keys', 'bad');
const got = new Set(walk(BAD, []).map((f) => f.split(': ')[0]));
const want = new Set();
for (const f of ['games/demo/main.c', 'games/demo/assets/input.cfg', 'games/demo/project.cwproj']) {
  readFileSync(join(BAD, f), 'utf8').split('\n').forEach((l, i) => {
    if (/FLAG/.test(l) || (/key:/.test(l) && !/^\s*#/.test(l) && !f.endsWith('.c'))) want.add(`tests/no-game-keys/bad/${f}:${i + 1}`);
  });
}
const miss = [...want].filter((w) => !got.has(w)), extra = [...got].filter((g) => !want.has(g));
if (miss.length || extra.length) {
  console.error(`no-game-keys: the control fixture is not reported exactly (missed ${miss.join(', ') || 'none'}; extra ${extra.join(', ') || 'none'})`);
  process.exit(1);
}
const dirs = process.argv.slice(2);
const bad = (dirs.length ? dirs : ['games']).flatMap((d) => walk(resolve(ROOT, d), []));
if (bad.length) {
  console.error(`no-game-keys: ${bad.length} finding(s). The games bind and name no keys: the host maps the keyboard to pad 0.`);
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`no-game-keys: ok (control: ${want.size} fixture findings reported exactly)`);
