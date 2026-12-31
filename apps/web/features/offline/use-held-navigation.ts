import { useMemo, useRef, type MouseEvent } from "react"
import { toastFailure } from "@meujogo/ui/components/ui/sonner"
import { CONNECTION_ERROR_TEXT, isApiReachable } from "../../lib/api-client"
import type { Navigation } from "../navigation/navigation"

const HELD_NOTICE = "held-navigation"

/** Another document, because the router of this one only knows this screen. */
const TO_DOCUMENT: Navigation = {
  push: (path) => window.location.assign(path),
  replace: (path) => window.location.replace(path),
  back: () => window.history.back(),
}

/** For a screen that is on the device: leaving it without network would only show the error of the browser. */
export function useHeldNavigation(open: Navigation = TO_DOCUMENT) {
  const isLeaving = useRef(false)

  return useMemo(() => {
    async function leave(go: () => void): Promise<void> {
      if (isLeaving.current) return
      isLeaving.current = true
      const isReachable = await isApiReachable()
      isLeaving.current = false
      if (isReachable) go()
      else toastFailure(CONNECTION_ERROR_TEXT, { id: HELD_NOTICE })
    }

    const navigation: Navigation = {
      push: (path) => void leave(() => open.push(path)),
      replace: (path) => void leave(() => open.replace(path)),
      back: () => void leave(() => open.back()),
    }

    function holdLink(event: MouseEvent): void {
      const link = event.target instanceof Element ? event.target.closest("a") : null
      if (!link || link.target === "_blank") return
      event.preventDefault()
      event.stopPropagation()
      navigation.push(link.href)
    }

    return { navigation, holdLink }
  }, [open])
}
