// Native CPU simulation. See Fighter's README for the separate engine build.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const build = resolve('build/health');
const cache = readFileSync(join(build, 'CMakeCache.txt'), 'utf8');
const [, engine] = cache.match(/^CMAKE_HOME_DIRECTORY:INTERNAL=(.+)$/m);
const out = mkdtempSync(join(build, 'first-hit-'));
console.log('Recording in', out);

function cw(status, ...args) {
  const result = spawnSync(process.execPath, [join(engine, 'tools/cw.mjs'), ...args],
    { encoding: 'utf8', timeout: 90000 });
  assert.equal(result.status, status, result.error?.message || result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}

const plan = join(out, 'search.json');
const p1 = 'sim.hp[0]', p2 = 'sim.hp[1]';
writeFileSync(plan, JSON.stringify({
  app: 'fighter_test', build, exe: join(build, 'project/fighter_test'),
  start: 130, depth: 5, budget: 24,
  goal: { sequence: [{ all: [{ field: p2, atMost: 890 }, { field: p1, equals: 920 }] }] },
  rewards: { 'sim.pos[0]': 1 },
  actions: [
    { buttons: ['right'], frames: 24 },
    { buttons: ['west'], frames: 28, hold: 3 },
    { buttons: ['south'], frames: 32, hold: 3 }
  ]
}, null, 2));

const search = join(out, 'search');
const { success } = cw(0, 'explore', plan, '--timeline', '--out', search);
assert.equal(success.frame, 187);
const recording = join(search, success.recording);
const replay = cw(0, 'replay', recording);
assert.equal(replay.comparison.match, true);
const trace = readFileSync(join(recording, 'trace.jsonl'), 'utf8').trim().split('\n');
assert.equal(trace.length, 187);
for (const [i, line] of trace.entries()) {
  const { frame, state } = JSON.parse(line);
  assert.equal(frame, i + 1);
  assert.equal(state[p1], 920, 'P1 health at frame ' + frame);
  assert.equal(state[p2], frame < 187 ? 950 : 890, 'P2 health at frame ' + frame);
}

// Keep the entire approach and the original assertions. Only remove the kick.
const miss = JSON.parse(readFileSync(join(recording, 'plan.json')));
assert.deepEqual(miss.input.pop(), { frame: 178, buttons: ['south'] });
const control = join(out, 'no-kick.json');
writeFileSync(control, JSON.stringify(miss, null, 2));
const { failure } = cw(1, 'run', control, '--out', join(out, 'no-kick'));
assert.equal(failure.field, p2);
assert.equal(failure.frame, 187);
assert.equal(failure.actual, 950);
console.log('PASS  Frame 187: P1 stays at 920, P2 takes 60 damage (zero without the kick).');
