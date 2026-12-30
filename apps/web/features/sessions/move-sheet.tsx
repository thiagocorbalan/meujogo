import { Icon } from "@meujogo/ui/components/icon"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { iconPath } from "@meujogo/ui/icons"
import type { Place } from "./draw-board"

export type Destination = {
  place: Place
  label: string
  /** Missing for the queue. */
  colorHex?: string
}

type MoveSheetProps = {
  name: string
  destinations: readonly Destination[]
  isOpen: boolean
  /** Another request is on its way. */
  isBusy: boolean
  onChoose: (place: Place) => void
  onClose: () => void
  /** The row of the player, wherever it is by then. */
  returnFocus: () => HTMLElement | null
}

/** Where who runs the game moves a player by hand. */
export function MoveSheet({ name, destinations, isOpen, isBusy, onChoose, onClose, returnFocus }: MoveSheetProps) {
  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent side="bottom" finalFocus={returnFocus} className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        <SheetHeader className="pr-14">
          <SheetTitle className="wrap-anywhere">Mover {name} para</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {destinations.map(({ place, label, colorHex }) => (
            <Button
              key={place}
              variant="secondary"
              className="justify-start"
              disabled={isBusy}
              onClick={() => onChoose(place)}
            >
              {colorHex ? <Vest hex={colorHex} size="lg" /> : <Icon path={iconPath("queue")} />}
              {label}
            </Button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  )
}
