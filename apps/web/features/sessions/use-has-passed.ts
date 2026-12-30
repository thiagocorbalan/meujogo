import { useEffect, useState } from "react"

/** The longest that `setTimeout` waits; above it, it does not wait at all. */
const LONGEST_WAIT_MS = 2 ** 31 - 1

/** Whether an instant of the device clock is behind. It draws the screen again when the instant passes. */
export function useHasPassed(instantMs: number): boolean {
  const [now, setNow] = useState(() => Date.now())
  const hasPassed = now > instantMs

  useEffect(() => {
    if (hasPassed) return
    const waitMs = Math.max(instantMs + 1 - Date.now(), 0)
    const timer = setTimeout(() => setNow(Date.now()), Math.min(waitMs, LONGEST_WAIT_MS))
    return () => clearTimeout(timer)
    // `now` starts the next wait of an instant beyond the longest one.
  }, [hasPassed, instantMs, now])

  return hasPassed
}
