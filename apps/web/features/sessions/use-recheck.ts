import { useEffect, useEffectEvent, useRef, useState } from "react"
import { createRetryWait } from "../live/retry-wait"

const MOST_RETRIES = 5

/**
 * Runs `check` as it is after the last render, once for however many times it is asked for while the screen is busy.
 * One that fails for now can be run again later, each time after a longer wait.
 */
export function useRecheck(check: () => void, isBusy: boolean) {
  const [asked, setAsked] = useState(0)
  const [retryWait] = useState(() => createRetryWait(() => setAsked((count) => count + 1)))
  const done = useRef(0)
  const retries = useRef(0)

  const checkIfAsked = useEffectEvent(() => {
    if (done.current === asked) return
    done.current = asked
    retryWait.cancel()
    check()
  })
  useEffect(() => {
    if (!isBusy) checkIfAsked()
  }, [asked, isBusy])
  useEffect(() => () => retryWait.cancel(), [retryWait])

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
