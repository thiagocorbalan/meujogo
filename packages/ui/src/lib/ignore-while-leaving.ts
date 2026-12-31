import type { SyntheticEvent } from "react"

/** For the popup of a modal, which stays on the screen while it closes, and so does what it opened on top of itself. */
export function ignoreWhileLeaving(event: SyntheticEvent<HTMLElement>): void {
  if (!event.currentTarget.hasAttribute("data-closed")) return
  event.preventDefault()
  event.stopPropagation()
}
