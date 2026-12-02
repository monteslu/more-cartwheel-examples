// The romdev server this script talks to: ROMDEV_URL, else http://127.0.0.1:$ROMDEV_PORT, else http://127.0.0.1:7331.
// A GPU pool job sets ROMDEV_URL (and ROMDEV_PORT) so the script reaches the server pinned to the job's GPU: a
// hardcoded address would put the job's GPU work on another server's GPU.
const raw = process.env.ROMDEV_URL || `http://127.0.0.1:${process.env.ROMDEV_PORT || 7331}`;
/** the server's base URL, no trailing slash */
export const ROMDEV_URL = raw.replace(/\/+$/, '');
/** the server's port (a number) */
export const ROMDEV_PORT = Number(new URL(ROMDEV_URL).port) || 80;
/** the server's host name */
export const ROMDEV_HOST = new URL(ROMDEV_URL).hostname;

// Feedback for whoever runs a gate: every gate reaches romdev through fetch, so this module counts the gate's romdev
// tool calls (printed as `romdev calls: N` when the run ends) and prints romdev's floodWarning to stderr the first time
// a response carries one (romdev adds it when a session loops request by request instead of using ranges and
// input({op:'policy'})).
let calls = 0, warned = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const res = await realFetch(input, init);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url ?? '';
  if (url.startsWith(ROMDEV_URL + '/tool/')) {
    calls++;
    if (!warned && /json/.test(res.headers.get('content-type') || '')) {
      const text = await res.clone().text();
      if (text.includes('"floodWarning"')) {
        const flood = JSON.parse(text).floodWarning;
        if (flood) { warned = true; console.error(`romdev: ${flood}`); }
      }
    }
  }
  return res;
};
process.on('exit', () => { if (calls) console.log(`romdev calls: ${calls}`); });
/** romdev tool calls this run has made so far */
export const romdevCalls = () => calls;
