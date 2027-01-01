import { useEffect, useState, type RefObject } from "react"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meujogo/ui/components/ui/dialog"
import { cn } from "@meujogo/ui/lib/utils"
import { useSettled } from "../../../lib/use-settled"
import { SaveFailure } from "../../courts/save-failure"
import { BlockedReason } from "../../forms/blocked-reason"
import { GROWS_UPWARDS } from "../../forms/grows-upwards"
import { SaveButton } from "../../forms/save-button"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import type { MatchPlace } from "./match-queries"
import { useTiebreak } from "./use-tiebreak"

type TiebreakDialogProps = {
  place: MatchPlace
  accountId: string
  /** As the server last gave it. */
  match: ReceivedMatch
  isOpen: boolean
  /** Why it cannot be settled for now. */
  blockedReason: string | undefined
  popupRef: RefObject<HTMLDivElement | null>
}

/** Stays until somebody chooses or, while the match can still go on, cancels: without that, the game does not go on. */
export function TiebreakDialog({ place, accountId, match, isOpen, blockedReason, popupRef }: TiebreakDialogProps) {
  const { teamId, error, saving, choose, confirm, cancel } = useTiebreak({ place, accountId, match })
  const settled = useSettled(isOpen ? `${match.endedAt ?? ""} ${blockedReason ?? ""}` : undefined)
  const isSaving = saving !== null
  const [canCancel, setCanCancel] = useState(match.canReopen)
  // Stays as it was on the way out.
  if (isOpen && canCancel !== match.canReopen) setCanCancel(match.canReopen)

  // The button that was tapped can go away with the refusal, and would take the focus out of the dialog.
  useEffect(() => {
    if (!canCancel && document.activeElement === document.body) popupRef.current?.focus()
  }, [canCancel, popupRef])

  return (
    <Dialog open={isOpen}>
      <DialogContent
        ref={popupRef}
        showCloseButton={false}
        initialFocus={popupRef}
        finalFocus={() => document.querySelector("h1")}
        className={cn(GROWS_UPWARDS, "[--half:12rem] sm:[--half:10rem]")}
      >
        <DialogHeader>
          <DialogTitle>Deu empate. Quem fica?</DialogTitle>
          <DialogDescription>Os dois levam 1 ponto e o empate conta no ELO.</DialogDescription>
        </DialogHeader>
        {/* Over the teams, which are buttons too. */}
        <BlockedReason reason={blockedReason} isInDialog>
          {(blockedById) => (
            <>
              {error ? <SaveFailure error={error} /> : null}
              <ListGroup aria-label="Quem fica">
                {teamsOf(match).map(({ id, name, colorHex }) => (
                  <ListRow
                    key={id}
                    start={<Vest hex={colorHex} size="sm" />}
                    title={name}
                    selected={id === teamId}
                    disabled={isSaving}
                    onClick={settled(() => choose(id))}
                  />
                ))}
              </ListGroup>
              <DialogFooter>
                {canCancel ? (
                  <SaveButton
                    variant="secondary"
                    isSaving={saving === "cancel"}
                    disabled={isSaving}
                    blockedById={blockedById}
                    onClick={settled(cancel)}
                  >
                    Cancelar
                  </SaveButton>
                ) : null}
                <SaveButton
                  isSaving={saving === "advance"}
                  disabled={isSaving || teamId === null}
                  blockedById={blockedById}
                  onClick={settled(confirm)}
                >
                  Confirmar
                </SaveButton>
              </DialogFooter>
            </>
          )}
        </BlockedReason>
      </DialogContent>
    </Dialog>
  )
}
