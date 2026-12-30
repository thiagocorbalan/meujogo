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
}

export function OpenSpots({ spots, players, savingIds, onPromote }: OpenSpotsProps) {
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
          <SaveButton
            variant="secondary"
            className="col-start-2 mt-2 justify-self-start"
            isSaving={savingIds.has(suggested.id)}
            onClick={() => onPromote(suggested, team.id)}
          >
            Colocar no time
          </SaveButton>
        ) : null}
      </Alert>
    )
  })
}
