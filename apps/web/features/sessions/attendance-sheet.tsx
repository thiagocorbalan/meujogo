import { useId } from "react"
import type { AttendancePlayer, AttendanceStatus, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { iconPath } from "@meujogo/ui/icons"
import { displayName } from "../players/player-names"
import { joinsQueue, statusChoices } from "./attendance-choices"

const CHOICES: Record<AttendanceStatus, { label: string; icon: string }> = {
  confirmed: { label: "Confirmado", icon: "check" },
  queued: { label: "Na fila", icon: "queue" },
  injured: { label: "Lesionado", icon: "injured" },
  declined: { label: "Não vai", icon: "close" },
}

type AttendanceSheetProps = {
  player: AttendancePlayer
  session: Session
  /** In the match that is not over yet. */
  isOnField: boolean
  isOpen: boolean
  isSaving: boolean
  onChoose: (status: AttendanceStatus) => void
  onClose: () => void
  /** Says whether the focus goes back to the row that opened the sheet. */
  returnFocus: () => boolean
}

/** Where who runs the game marks a player. */
export function AttendanceSheet({
  player,
  session,
  isOnField,
  isOpen,
  isSaving,
  onChoose,
  onClose,
  returnFocus,
}: AttendanceSheetProps) {
  const noteId = useId()
  const hasNote = joinsQueue(player, session)

  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent side="bottom" finalFocus={returnFocus} className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        <SheetHeader className="pr-14">
          <SheetTitle className="wrap-anywhere">Presença de {displayName(player)}</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {statusChoices(player, session, isOnField).map((status) => {
            const isNoted = hasNote && status === "confirmed"
            return (
              <div key={status} className="flex flex-col gap-1">
                <Button
                  variant="secondary"
                  className="justify-start"
                  aria-describedby={isNoted ? noteId : undefined}
                  disabled={isSaving}
                  onClick={() => onChoose(status)}
                >
                  <Icon path={iconPath(CHOICES[status].icon)} />
                  {CHOICES[status].label}
                </Button>
                {isNoted ? (
                  <p id={noteId} className="px-5 pb-1 text-sm text-muted-foreground">
                    Vai para o fim da fila.
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}
