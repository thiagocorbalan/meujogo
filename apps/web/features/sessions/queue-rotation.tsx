import { useId } from "react"
import type { NextMatch, TeamIdentity } from "@meujogo/shared"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerCheckRow } from "@meujogo/ui/components/mj/player-check-row"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useSettled } from "../../lib/use-settled"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { displayName } from "../players/player-names"
import { enteringText, ONLY_ADMIN_CHOOSES } from "./next-match-texts"
import { idsOf } from "./next-match-view"
import { PlayerRow } from "./player-row"
import { SetupFailure } from "./setup-failure"
import { TeamChoice } from "./team-choice"
import type { QueueRotationChoices } from "./use-queue-rotation"

type Rotation = NonNullable<NextMatch["rotation"]>

type QueueRotationProps = {
  /** Missing until somebody chooses which team receives the queue. */
  rotation: Rotation | null
  /** The two of the last match. */
  teams: readonly TeamIdentity[]
  isAdmin: boolean
  choices: QueueRotationChoices
  isBusy: boolean
}

/** The queue enters a team, and as many leave it. */
export function QueueRotation({ rotation, teams, isAdmin, choices, isBusy }: QueueRotationProps) {
  const titleId = useId()
  const { teamId: chosenId, failure, chooseTeam } = choices
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <SectionTitle id={titleId} title="Rodízio da fila" />
      {!rotation || rotation.canChangeTeam ? (
        <Panel>
          <TeamChoice
            label="Em qual time a fila entra?"
            teams={teams}
            value={chosenId}
            isBusy={isBusy}
            onChange={(teamId) => {
              if (teamId) chooseTeam(teamId)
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
            <WhoLeaves rotation={rotation} choices={choices} isBusy={isBusy} />
          ) : (
            <p className="text-sm font-medium text-muted-foreground">{ONLY_ADMIN_CHOOSES}</p>
          )}
        </>
      ) : null}
      {failure ? <SetupFailure error={failure} /> : null}
    </section>
  )
}

type WhoLeavesProps = Pick<QueueRotationProps, "choices" | "isBusy"> & { rotation: Rotation }

function WhoLeaves({ rotation, choices, isBusy }: WhoLeavesProps) {
  const countId = useId()
  const { team, entering, leavingCount, canLeave } = rotation
  const { leavingIds, isRotating, mark, rotate } = choices
  const settled = useSettled([team.id, leavingCount, ...idsOf(entering)].join())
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
            isBusy={isBusy}
            onChange={(isMarked) => mark(player.id, isMarked)}
          />
        ))}
      </ListGroup>
      <p id={countId} role="status" className="text-sm font-medium text-muted-foreground">
        {leavingIds.length} de {leavingCount} para sair
      </p>
      <SaveButton
        isSaving={isRotating}
        disabled={isBusy || leavingIds.length !== leavingCount}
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
