import { useEffect, useEffectEvent, useRef, useState } from "react"
import { createRetryWait } from "../live/retry-wait"

const MOST_RETRIES = 5
/** The API counts the checks along with what the person asks for, and changes can come one after the other. */
const LEAST_GAP_MS = 6_000

/**
 * Runs `check` as it is after the last render, once for however many times it is asked for while the screen is busy or
 * the last one was too recent. It returns whether anything was sent, because only then does the next one wait.
 * One that fails for now can be run again later, each time after a longer wait.
 */
export function useRecheck(check: () => boolean, isBusy: boolean) {
  const [asked, setAsked] = useState(0)
  const [retryWait] = useState(() => createRetryWait(() => setAsked((count) => count + 1)))
  const done = useRef(0)
  const retries = useRef(0)
  const nextAt = useRef(0)
  const turnTimer = useRef<number | undefined>(undefined)

  const checkIfAsked = useEffectEvent(() => {
    if (done.current === asked) return
    window.clearTimeout(turnTimer.current)
    // Not the time of day, which can be set back.
    const waitMs = nextAt.current - performance.now()
    if (waitMs > 0) {
      turnTimer.current = window.setTimeout(() => setAsked((count) => count + 1), waitMs)
      return
    }
    done.current = asked
    retryWait.cancel()
    if (check()) nextAt.current = performance.now() + LEAST_GAP_MS
  })
  useEffect(() => {
    if (!isBusy) checkIfAsked()
  }, [asked, isBusy])
  useEffect(
    () => () => {
      retryWait.cancel()
      window.clearTimeout(turnTimer.current)
    },
    [retryWait]
  )

  return {
    askForCheck: () => {
      retries.current = 0
      retryWait.reset()
      setAsked((count) => count + 1)
    },
    checkLater: () => {
      if (retries.current >= MOST_RETRIES) return
      retries.current += 1
      retryWait.start()
    },
  }
}
