"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"

/**
 * A link or button that opens another screen goes away with the one it was on, and the browser drops the
 * focus on the page. This takes it to the title of the new screen, unless something there already has it.
 */
export function ScreenFocus() {
  const pathname = usePathname()
  const focusedPathname = useRef(pathname)

  useEffect(() => {
    if (focusedPathname.current === pathname) return
    focusedPathname.current = pathname
    if (document.activeElement !== document.body) return
    // The router already placed the scroll, which going back restores.
    document.querySelector("h1")?.focus({ preventScroll: true })
  }, [pathname])

  return null
}
