import { useId } from "react"
import type { NextMatch, TeamIdentity } from "@meujogo/shared"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerCheckRow } from "@meujogo/ui/components/mj/player-check-row"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { useSettled } from "../match/ui/use-settled"
import { displayName } from "../players/player-names"
import { enteringText, ONLY_ADMIN_CHOOSES } from "./next-match-texts"
import { PlayerRow } from "./player-row"
import { SetupFailure } from "./setup-failure"
import { TeamChoice } from "./team-choice"
import type { NextMatchChoices } from "./use-next-match"

type Rotation = NonNullable<NextMatch["rotation"]>

type QueueRotationProps = {
  /** Missing until somebody chooses which team receives the queue. */
  rotation: Rotation | null
  /** The two of the last match. */
  teams: readonly TeamIdentity[]
  isAdmin: boolean
  choices: NextMatchChoices
}

/** The queue enters a team, and as many leave it. */
export function QueueRotation({ rotation, teams, isAdmin, choices }: QueueRotationProps) {
  const titleId = useId()
  const { queueTeamId, isSaving, rotationFailure, chooseQueueTeam } = choices
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <SectionTitle id={titleId} title="Rodízio da fila" />
      {!rotation || rotation.canChangeTeam ? (
        <Panel>
          <TeamChoice
            label="Em qual time a fila entra?"
            teams={teams}
            value={queueTeamId}
            isBusy={isSaving}
            onChange={(teamId) => {
              if (teamId) chooseQueueTeam(teamId)
            }}
          />
        </Panel>
      ) : null}
      {rotation ? (
        <>
          <ListGroup title={enteringText(rotation)}>
            {rotation.entering.map((player) => (
              <PlayerRow key={player.id} player={player} />
            ))}
          </ListGroup>
          {isAdmin ? (
            <WhoLeaves rotation={rotation} choices={choices} />
          ) : (
            <p className="text-sm font-medium text-muted-foreground">{ONLY_ADMIN_CHOOSES}</p>
          )}
        </>
      ) : null}
      {rotationFailure ? <SetupFailure error={rotationFailure} /> : null}
    </section>
  )
}

function WhoLeaves({ rotation, choices }: { rotation: Rotation; choices: NextMatchChoices }) {
  const countId = useId()
  const { team, entering, leavingCount, canLeave } = rotation
  const { leavingIds, isSaving, isRotating, mark, rotate } = choices
  const settled = useSettled([team.id, leavingCount, ...entering.map(({ id }) => id)].join())
  return (
    <>
      <ListGroup title={`Quem sai? Escolha ${String(leavingCount)}`} aria-label="Quem sai?">
        {canLeave.map((player) => (
          <PlayerCheckRow
            key={player.id}
            name={displayName(player)}
            initials={initialsOf(displayName(player))}
            photo={player.avatarUrl ?? undefined}
            isChecked={leavingIds.includes(player.id)}
            isBusy={isSaving}
            onChange={(isMarked) => mark(player.id, isMarked)}
          />
        ))}
      </ListGroup>
      <p id={countId} role="status" className="text-sm font-medium text-muted-foreground">
        {leavingIds.length} de {leavingCount} para sair
      </p>
      <SaveButton
        isSaving={isRotating}
        disabled={isSaving || leavingIds.length !== leavingCount}
        focusableWhenDisabled
        aria-describedby={countId}
        onClick={settled(rotate)}
        className="aria-disabled:opacity-45"
      >
        Confirmar quem sai
      </SaveButton>
    </>
  )
}
