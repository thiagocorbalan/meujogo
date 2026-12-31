import type { DeviceMoment } from "./server-clock"

/** More than what an adjustment by the network usually is. */
const TOLERANCE_MS = 2_000

/**
 * The clock that nobody can adjust can stop while the device sleeps, and the one on the wall can be changed. Either way
 * they come apart, and whether the page was being shown tells which one it most likely was.
 */
export function createSteadyClock() {
  let isAway = false
  let sleptMs = 0
  let apartMs = Date.now() - performance.now()
  let jumpedAtMs: number | undefined

  function read(): DeviceMoment {
    const wallMs = Date.now()
    const runningMs = performance.now()
    const jumpMs = wallMs - runningMs - apartMs
    if (Math.abs(jumpMs) > TOLERANCE_MS) {
      apartMs += jumpMs
      if (isAway) sleptMs += Math.max(0, jumpMs)
      jumpedAtMs = runningMs + sleptMs
    }
    return { ms: runningMs + sleptMs, wallMs, jumpedAtMs }
  }

  return {
    read,
    /** What came apart until now is of how the page was before it. */
    setAway(isAwayNow: boolean): void {
      read()
      isAway = isAwayNow
    },
  }
}
