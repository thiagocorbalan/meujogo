import { useCallback, useEffect, useRef, useState } from "react"
import { TRAVERSAL_EVENT } from "./traversal"

type LeaveGuard = {
  isAsking: boolean
  /** Runs `leave` at once, or after the person agrees to lose what is on the screen. */
  onLeave: (leave: () => void) => void
  stay: () => void
  leave: () => void
  /** From here on nothing asks: what was on the screen is safe. */
  release: () => void
}

/** Asks before the back button, the browser history or closing the tab throws away what is on the screen. */
export function useLeaveGuard(isActive: boolean): LeaveGuard {
  const [isAsking, setIsAsking] = useState(false)
  const pending = useRef<() => void>(null)
  const isReleased = useRef(false)
  // A save can end while the question is open, and then there is nothing left to lose.
  if (isAsking && !isActive) setIsAsking(false)

  const ask = useCallback((leave: () => void) => {
    pending.current = leave
    setIsAsking(true)
  }, [])

  useEffect(() => {
    if (!isActive) return
    const ownIndex = historyIndex()
    let isReturning = false

    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (!isReleased.current) event.preventDefault()
    }

    // The browser has already moved when it tells. The router must not know until the person decides, so this
    // goes back to the entry of this screen and only then asks.
    function holdTraversal(event: Event) {
      if (isReleased.current) return
      event.preventDefault()
      if (isReturning) {
        isReturning = false
        return
      }
      const index = historyIndex()
      const distance = ownIndex !== null && index !== null && index !== ownIndex ? ownIndex - index : 1
      isReturning = true
      window.history.go(distance)
      ask(() => window.history.go(-distance))
    }

    window.addEventListener("beforeunload", warnBeforeUnload)
    window.addEventListener(TRAVERSAL_EVENT, holdTraversal)
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload)
      window.removeEventListener(TRAVERSAL_EVENT, holdTraversal)
    }
  }, [isActive, ask])

  const release = useCallback(() => {
    isReleased.current = true
  }, [])

  return {
    isAsking,
    onLeave: (leave) => (isActive && !isReleased.current ? ask(leave) : leave()),
    stay: () => setIsAsking(false),
    leave: () => {
      release()
      setIsAsking(false)
      pending.current?.()
    },
    release,
  }
}

/** Older browsers do not say where they are in the history. */
function historyIndex(): number | null {
  return "navigation" in window ? (window.navigation.currentEntry?.index ?? null) : null
}
