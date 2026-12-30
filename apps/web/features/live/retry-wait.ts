const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 30_000

export interface RetryWait {
  /** Tries again after a wait that grows at each start. */
  start(): void
  cancel(): void
  /** What failed works again: the next wait is short. */
  reset(): void
}

export function createRetryWait(retry: () => void): RetryWait {
  let timer: number | undefined
  let failures = 0

  function start(): void {
    const longestMs = Math.min(FIRST_WAIT_MS * 2 ** failures, LONGEST_WAIT_MS)
    failures += 1
    // So that the devices that a restart of the API drops together do not come back together.
    timer = window.setTimeout(retry, (longestMs / 2) * (1 + Math.random()))
  }

  return {
    start,
    cancel: () => window.clearTimeout(timer),
    reset: () => {
      failures = 0
    },
  }
}
