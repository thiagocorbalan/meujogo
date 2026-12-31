import { useLayoutEffect } from "react"

/** One for the whole page, as there is one finger, and what it finds can be on the screen that comes next. */
let closedAtMs = -Infinity

/** For each kind of modal, whose place under the finger is taken by what was behind it. */
export function useModalClose(isOpen = false): void {
  useLayoutEffect(() => {
    if (!isOpen) return
    return () => {
      closedAtMs = performance.now()
    }
  }, [isOpen])
}

export function msSinceModalClose(): number {
  return performance.now() - closedAtMs
}
