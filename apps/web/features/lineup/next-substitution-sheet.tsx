import { useState } from "react"
import type { AttendancePlayer, Session } from "@meujogo/shared"
import { QuestionSheet } from "../forms/question-sheet"
import { pickerPlayer } from "../players/picker-player"
import { isSubstituted, useLanded, useSubstituteBetweenMatches } from "../sessions/lineup-writes"
import { SetupFailure } from "../sessions/setup-failure"
import { enteredText, injuredText } from "./lineup-texts"
import type { LineupDialogProps } from "./next-lineup"
import { squadOf } from "./squad"
import { SquadPending } from "./squad-pending"
import { NO_EXCHANGE, stepOf, SubstitutionSteps, type Exchange, type ExchangeDraft } from "./substitution-steps"
import { useSquadReading } from "./use-squad-reading"
import { byOrigin, enteringSections, nameAmong } from "./who-comes-in"

/** Mounted again each time that it opens. */
export function NextSubstitutionSheet(props: LineupDialogProps) {
  const { slug, session, email, isOpen, onClose, finalFocus } = props
  const reading = useSquadReading({ slug, sessionId: session.id, email, unsaved: "Ninguém foi substituído." })
  if (reading.players) return <Substitution {...props} players={reading.players} />
  return (
    <QuestionSheet isOpen={isOpen} step="pending" onClose={onClose} finalFocus={finalFocus}>
      <SquadPending title="Substituir jogador" reading={reading} />
    </QuestionSheet>
  )
}

function Substitution({
  slug,
  session,
  email,
  players,
  isOpen,
  begin,
  follow,
  onClose,
  finalFocus,
}: LineupDialogProps & { players: readonly AttendancePlayer[] }) {
  const [draft, setDraft] = useState(NO_EXCHANGE)
  /** Of who leaves, as the person saw it. */
  const [seenTeamId, setSeenTeamId] = useState<string | null>(null)
  const saving = useSubstituteBetweenMatches(slug, session.id, email)
  const { teams, config } = session
  const { goalkeeperMode } = config
  const night = { squad: squadOf({ goalkeeperMode, players }, { reservedGoalkeeperIds: [] }), players, teams, field: null }
  const goalkeepers = byOrigin(night).goalkeepers
  const steps = {
    draft,
    leaving: [
      ...teams.map((team) => ({ title: team.name, vestHex: team.colorHex, players: team.players.map(pickerPlayer) })),
      { title: "Goleiros", players: goalkeepers.map(pickerPlayer) },
    ],
    isInGoal: (playerId: string) => goalkeepers.some(({ id }) => id === playerId),
    enteringFor: (outPlayerId: string) => {
      const teamId = teamIdOf(session, outPlayerId)
      return enteringSections(night, (player) => player.teamId === null || player.teamId !== teamId)
    },
  }

  useLanded(saving, (request) => isSubstituted(session, players, request), onClose)

  const { error, isPending } = saving
  const { outPlayerId: leavingId } = draft
  // Refused because they are no longer where the person saw them: who leaves is chosen again.
  if (error && !saving.isLastLost && leavingId !== undefined && teamIdOf(session, leavingId) !== seenTeamId) {
    setDraft(NO_EXCHANGE)
  }

  function choose(chosen: ExchangeDraft) {
    saving.reset()
    if (chosen.outPlayerId !== undefined && chosen.outPlayerId !== leavingId) {
      setSeenTeamId(teamIdOf(session, chosen.outPlayerId))
    }
    setDraft(chosen)
  }

  function submit(exchange: Exchange) {
    // The sheet can still be tapped on its way out.
    if (!isOpen || !begin()) return
    const { outPlayerId, inPlayerId, reason } = exchange
    const outName = nameAmong(steps.leaving, outPlayerId)
    saving.write(
      {
        request: { outPlayerId, inPlayerId: inPlayerId ?? undefined, reason, teamId: seenTeamId },
        doneText:
          inPlayerId === null
            ? injuredText(outName)
            : enteredText(nameAmong(steps.enteringFor(outPlayerId), inPlayerId), outName),
        onAnswer: follow([seenTeamId, teamIdOf(session, inPlayerId)]),
      },
      { onSuccess: onClose }
    )
  }

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={stepOf(steps)}
      onClose={() => {
        if (!isPending) onClose()
      }}
      finalFocus={finalFocus}
    >
      <SubstitutionSteps
        {...steps}
        onDraft={choose}
        isSaving={isPending}
        failure={error ? <SetupFailure error={error} /> : null}
        onSubmit={submit}
      />
    </QuestionSheet>
  )
}

function teamIdOf({ teams }: Session, playerId: string | null): string | null {
  return teams.find(({ players }) => players.some(({ id }) => id === playerId))?.id ?? null
}
