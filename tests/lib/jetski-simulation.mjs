// State-only runs use the native fixed clock and the same input script.
// Keep the software-rendered run available for counter parity checks.
export function simulationArgs(shot) {
  if (process.env.JETSKI_RENDER_CHECKS!=='1') return ['--simulate'];
  return shot ? ['--gpu','gl','--shot',shot] : ['--gpu','gl'];
}
