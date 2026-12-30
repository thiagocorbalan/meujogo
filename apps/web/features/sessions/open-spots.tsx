import { useLayoutEffect, useRef } from "react"
import type { AttendancePlayer, OpenSpot } from "@meujogo/shared"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { SaveButton } from "../forms/save-button"
import { displayName } from "../players/player-names"

type OpenSpotsProps = {
  spots: readonly OpenSpot[]
  players: readonly AttendancePlayer[]
  savingIds: ReadonlySet<string>
  /** Only for who runs the game. */
  onPromote?: (player: AttendancePlayer, teamId: string) => void
  /** The button that had the focus is gone. */
  onFocusLost: () => void
}

export function OpenSpots({ spots, players, savingIds, onPromote, onFocusLost }: OpenSpotsProps) {
  return spots.map(({ team, suggestedPlayerId }) => {
    const suggested = players.find(({ id }) => id === suggestedPlayerId)
    return (
      <Alert key={team.id} role="status">
        <Vest hex={team.colorHex} size="lg" />
        <AlertTitle>Abriu uma vaga no {team.name}.</AlertTitle>
        {suggested ? (
          <AlertDescription className="wrap-anywhere">{displayName(suggested)} é o 1º da fila.</AlertDescription>
        ) : null}
        {suggested && onPromote ? (
          <PromoteButton
            isSaving={savingIds.has(suggested.id)}
            onClick={() => onPromote(suggested, team.id)}
            onFocusLost={onFocusLost}
          />
        ) : null}
      </Alert>
    )
  })
}

type PromoteButtonProps = { isSaving: boolean; onClick: () => void; onFocusLost: () => void }

function PromoteButton({ isSaving, onClick, onFocusLost }: PromoteButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const onFocusLostRef = useRef(onFocusLost)

  useLayoutEffect(() => {
    onFocusLostRef.current = onFocusLost
  })

  useLayoutEffect(() => {
    const button = buttonRef.current
    // The clean-up of a layout effect still finds the button in the document, with the focus.
    return () => {
      if (document.activeElement === button) onFocusLostRef.current()
    }
  }, [])

  return (
    <SaveButton
      ref={buttonRef}
      variant="secondary"
      className="col-start-2 mt-2 justify-self-start"
      isSaving={isSaving}
      onClick={onClick}
    >
      Colocar no time
    </SaveButton>
  )
}
