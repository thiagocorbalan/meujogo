import { useEffect, useRef, type ReactNode } from "react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { useSettled } from "../../lib/use-settled"

type QuestionSheetProps = {
  isOpen: boolean
  /** The question on the screen, when there is more than one. */
  step?: string
  onClose: () => void
  /** While it is on the screen, also on the way out. */
  onHold?: (isHeld: boolean) => void
  /** What takes the focus on the way out, when what opened the sheet is gone. */
  finalFocus?: () => HTMLElement | null
  children: ReactNode
}

/** A question about what happened on the field. Closed without an answer, it records nothing, and on its way out it takes no answer. */
export function QuestionSheet({ isOpen, step = "", onClose, onHold, finalFocus, children }: QuestionSheetProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  // The outside takes the place of the row that was tapped, when the next question is shorter.
  const settled = useSettled(`${String(isOpen)} ${step}`)
  const closeFromOutside = settled(onClose)

  useEffect(() => {
    if (isOpen) onHold?.(true)
  }, [isOpen, onHold])
  useEffect(() => () => onHold?.(false), [onHold])

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open, { reason }) => {
        if (!open) (reason === "outside-press" ? closeFromOutside : onClose)()
      }}
      onOpenChangeComplete={(open) => (open ? undefined : onHold?.(false))}
    >
      <SheetContent
        ref={contentRef}
        side="bottom"
        initialFocus={() => contentRef.current?.querySelector<HTMLElement>("[data-slot=sheet-title]")}
        finalFocus={() => finalFocus?.() ?? true}
        // It can still be tapped on its way out, and so can what it opened on top of itself.
        onClickCapture={(event) => (isOpen ? undefined : event.stopPropagation())}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0"
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}
