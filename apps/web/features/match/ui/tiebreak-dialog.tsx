import type { RefObject } from "react"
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
import { useSettled } from "../../../lib/use-settled"
import { SaveFailure } from "../../courts/save-failure"
import { SaveButton } from "../../forms/save-button"
import type { ReceivedMatch } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import type { MatchPlace } from "./match-queries"
import { useTiebreak } from "./use-tiebreak"

type TiebreakDialogProps = {
  place: MatchPlace
  email: string
  /** As the server last gave it. */
  match: ReceivedMatch
  isOpen: boolean
  popupRef: RefObject<HTMLDivElement | null>
}

/** Stays until somebody chooses or cancels: without that, the game does not go on. */
export function TiebreakDialog({ place, email, match, isOpen, popupRef }: TiebreakDialogProps) {
  const { teamId, error, saving, choose, confirm, cancel } = useTiebreak({ place, email, match })
  const settled = useSettled(isOpen ? (match.endedAt ?? undefined) : undefined)
  const isSaving = saving !== null

  return (
    <Dialog open={isOpen}>
      <DialogContent
        ref={popupRef}
        showCloseButton={false}
        initialFocus={popupRef}
        finalFocus={() => document.querySelector("h1")}
      >
        <DialogHeader>
          <DialogTitle>Deu empate. Quem fica?</DialogTitle>
          <DialogDescription>Os dois levam 1 ponto e o empate conta no ELO.</DialogDescription>
        </DialogHeader>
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
        {error ? <SaveFailure error={error} /> : null}
        <DialogFooter>
          <SaveButton variant="secondary" isSaving={saving === "cancel"} disabled={isSaving} onClick={settled(cancel)}>
            Cancelar
          </SaveButton>
          <SaveButton isSaving={saving === "advance"} disabled={isSaving || teamId === null} onClick={settled(confirm)}>
            Confirmar
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
