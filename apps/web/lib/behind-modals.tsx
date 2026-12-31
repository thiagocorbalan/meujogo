import type { ReactNode, SyntheticEvent } from "react"
import { msSinceModalClose } from "@meujogo/ui/lib/modal-close"
import { DOUBLE_TAP_MS } from "./double-tap"

/**
 * For a screen that opens sheets and dialogs, which can be inside it: for an instant after one of them closes, a tap on
 * what was behind it does nothing, because it is the second one of a double. The keyboard is not held, because it acts
 * on what has the focus.
 */
export function BehindModals({ children }: { children: ReactNode }) {
  return (
    <div
      className="contents"
      // Menus open with the press, before the click.
      onPointerDownCapture={holdSecondTap}
      onMouseDownCapture={holdSecondTap}
      onClickCapture={(event) => {
        const isFromKeyboard = event.detail === 0
        if (!isFromKeyboard) holdSecondTap(event)
      }}
    >
      {children}
    </div>
  )
}

function holdSecondTap(event: SyntheticEvent<HTMLElement>): void {
  // What is in a portal also gets here, by the tree of the components.
  const isBehind = event.target instanceof Node && event.currentTarget.contains(event.target)
  if (!isBehind || msSinceModalClose() >= DOUBLE_TAP_MS) return
  event.preventDefault()
  event.stopPropagation()
}
