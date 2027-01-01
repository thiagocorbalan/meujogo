import { useEffect, useState } from "react"
import { flushSync } from "react-dom"

export function useBackToTab(check: () => void): void {
  useEffect(() => {
    const checkWhenSeen = () => (document.visibilityState === "visible" ? check() : undefined)
    document.addEventListener("visibilitychange", checkWhenSeen)
    return () => document.removeEventListener("visibilitychange", checkWhenSeen)
  }, [check])
}

/**
 * The browser can store this document on the way out and restore it as it was, account included, after
 * a sign-out. The account is hidden before the page is stored and stays so until `check` is done.
 */
export function useRestoredPage(isSignedIn: boolean, check: () => Promise<void>): boolean {
  const [isHidden, setIsHidden] = useState(false)

  useEffect(() => {
    function hide(event: PageTransitionEvent) {
      if (event.persisted && isSignedIn) flushSync(() => setIsHidden(true))
    }
    async function restore(event: PageTransitionEvent) {
      if (!event.persisted) return
      hide(event)
      await check()
      setIsHidden(false)
    }
    const checkRestored = (event: PageTransitionEvent) => void restore(event)

    window.addEventListener("pagehide", hide)
    window.addEventListener("pageshow", checkRestored)
    return () => {
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", checkRestored)
    }
  }, [isSignedIn, check])

  return isHidden
}
