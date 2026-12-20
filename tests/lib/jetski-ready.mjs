// Shader compilation and asset streaming advance host frames without ticking the race.
// Accept either a raw MCP tools/call result or a client that already decoded its text.
export async function waitForJetski(call) {
  for (let frames = 10; frames <= 3600; frames += 10) {
    await call('frame', { op: 'step', frames: 10 });
    const result = await call('wasm', { op: 'read', name: 'cw.tick' });
    const field = result.content ? JSON.parse(result.content[0].text) : result;
    const tick = Number(field.values ?? field.value);
    if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('Invalid cw.tick ' + JSON.stringify(field));
    if (tick > 0) return tick;
  }
  throw new Error('Jetski never started ticking after 3600 host frames');
}
