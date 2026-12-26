import { useEffect, useRef, type RefObject } from "react"

/** Turns true once the screen is gone, so a late answer can be dropped. */
export function useHasLeft(): RefObject<boolean> {
  const hasLeft = useRef(false)
  useEffect(() => {
    hasLeft.current = false
    return () => {
      hasLeft.current = true
    }
  }, [])
  return hasLeft
}
