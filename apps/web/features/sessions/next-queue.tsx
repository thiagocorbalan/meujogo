import type { Ref } from "react"
import type { NextMatch, TeamIdentity } from "@meujogo/shared"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import type { Pair } from "./next-match-view"
import { teamsOf } from "./next-match-view"
import { PlayerRow } from "./player-row"
import { teamNameOf } from "./use-new-team"

type NextQueueProps = {
  next: NextMatch
  /** The queue enters a team by the rotation, which already shows who is in it. */
  isRotated: boolean
  isBusy: boolean
  formRef: Ref<HTMLButtonElement>
  onForm: () => void
}

/** Who waits for a place, and the team that they can form. */
export function NextQueue({ next: { queue, newTeam }, isRotated, isBusy, formRef, onForm }: NextQueueProps) {
  const waiting = isRotated ? [] : queue
  if (waiting.length === 0 && !newTeam) return null
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Na fila" />
      {waiting.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground">A fila entra por substituição ou formando um time novo.</p>
          <ListGroup>
            {waiting.map((player) => (
              <PlayerRow key={player.id} player={player} />
            ))}
          </ListGroup>
        </>
      ) : null}
      {newTeam ? (
        <ListGroup>
          <ListRow
            height="auto"
            start={<Vest hex={newTeam.vest.hex} size="lg" />}
            title={`Formar ${teamNameOf(newTeam.vest)} com a fila`}
            chevron
            disabled={isBusy}
            buttonRef={formRef}
            onClick={onForm}
          />
        </ListGroup>
      ) : null}
    </section>
  )
}

/** The teams that are not in the match, from the next to play to the last. */
export function WaitingTeams({ next, pair }: { next: NextMatch; pair: Pair }) {
  const isWaiting = ({ id }: TeamIdentity) => id !== pair.teamAId && id !== pair.teamBId
  const teams = teamsOf(next).filter(isWaiting)
  if (teams.length === 0) return null
  return (
    <ListGroup title="Aguardando">
      {teams.map(({ id, name, colorHex }) => (
        <ListRow key={id} height="auto" start={<Vest hex={colorHex} size="lg" />} title={name} />
      ))}
    </ListGroup>
  )
}
