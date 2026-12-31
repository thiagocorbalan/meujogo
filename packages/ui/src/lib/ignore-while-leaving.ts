import type { MouseEvent, MouseEventHandler } from "react"

/** For the popup of a modal, which stays on the screen while it closes, and so does what it opened on top of itself. */
export function ignoreWhileLeaving(onClickCapture?: MouseEventHandler<HTMLDivElement>) {
  return (event: MouseEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasAttribute("data-closed")) return onClickCapture?.(event)
    event.preventDefault()
    event.stopPropagation()
  }
}
