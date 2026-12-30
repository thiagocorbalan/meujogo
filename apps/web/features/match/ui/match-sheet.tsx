import type { ReactNode } from "react"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"

type MatchSheetProps = { isOpen: boolean; onClose: () => void; children: ReactNode }

/** A question about what happened on the field. Closed without an answer, it records nothing. */
export function MatchSheet({ isOpen, onClose, children }: MatchSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        {children}
      </SheetContent>
    </Sheet>
  )
}
