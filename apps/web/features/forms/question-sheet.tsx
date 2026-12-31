import { useRef, type ReactNode } from "react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { useSettled } from "../../lib/use-settled"

type QuestionSheetProps = {
  isOpen: boolean
  /** The question on the screen, when there is more than one. */
  step?: string
  onClose: () => void
  /** Once it is out of the screen, and gave the focus back. */
  onClosed?: () => void
  /** What takes the focus on the way out, when what opened the sheet is gone. */
  finalFocus?: () => HTMLElement | null
  children: ReactNode
}

/** A question about what happened on the field. Closed without an answer, it records nothing. */
export function QuestionSheet({ isOpen, step = "", onClose, onClosed, finalFocus, children }: QuestionSheetProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  // The outside takes the place of the row that was tapped, when the next question is shorter.
  const settled = useSettled(`${String(isOpen)} ${step}`)
  const closeFromOutside = settled(onClose)

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open, { reason }) => {
        if (!open) (reason === "outside-press" ? closeFromOutside : onClose)()
      }}
      onOpenChangeComplete={(open) => (open ? undefined : onClosed?.())}
    >
      <SheetContent
        ref={contentRef}
        side="bottom"
        initialFocus={() => contentRef.current?.querySelector<HTMLElement>("[data-slot=sheet-title]")}
        finalFocus={() => finalFocus?.() ?? true}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0"
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}
