import { useState } from "react"
import type { AttendancePlayer, Session, SubstituteBetweenMatchesRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { QuestionSheet } from "../forms/question-sheet"
import { squadOf } from "../match/application/squad"
import { pickerPlayer } from "../players/picker-player"
import { attendanceQuery } from "../sessions/attendance-queries"
import { isSubstituted, useLanded, useSubstituteBetweenMatches } from "../sessions/lineup-writes"
import { SetupFailure } from "../sessions/setup-failure"
import { enteredText, injuredText } from "./lineup-texts"
import type { LineupDialogProps } from "./next-lineup"
import { SquadPending } from "./squad-pending"
import { NO_EXCHANGE, stepOf, SubstitutionSteps, type Exchange } from "./substitution-steps"
import { useSquadReading } from "./use-squad-reading"
import { byOrigin, enteringSections, nameAmong } from "./who-comes-in"

/** Mounted again each time that it opens. */
export function NextSubstitutionSheet(props: LineupDialogProps) {
  const { slug, session, email, isOpen, onClose, finalFocus } = props
  const reading = useSquadReading({ slug, sessionId: session.id, email, unsaved: "Ninguém foi substituído." })
  const { data } = useQuery({ ...attendanceQuery(slug, session.id), enabled: false })
  if (reading.isRead && data) return <Substitution {...props} players={data.players} />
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
  /** As told once it is saved, when who left is no longer where they were. */
  const [doneText, setDoneText] = useState("")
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

  function finish() {
    toast.success(doneText)
    onClose()
  }

  useLanded(saving.lost !== null && isSubstituted(session, players, saving.lost), finish)

  function submit(exchange: Exchange) {
    // The sheet can still be tapped on its way out.
    if (!isOpen || !begin()) return
    const { outPlayerId, inPlayerId } = exchange
    const outName = nameAmong(steps.leaving, outPlayerId)
    const text =
      inPlayerId === null
        ? injuredText(outName)
        : enteredText(nameAmong(steps.enteringFor(outPlayerId), inPlayerId), outName)
    const teamIds = [outPlayerId, inPlayerId].map((id) => teamIdOf(session, id))
    const endWrite = follow(teamIds)
    setDoneText(text)
    saving.mutate(requestOf(session, exchange), {
      onSuccess: () => {
        toast.success(text)
        onClose()
      },
      onSettled: endWrite,
    })
  }

  const { error, isPending } = saving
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
        onDraft={(chosen) => {
          saving.reset()
          setDraft(chosen)
        }}
        isSaving={isPending}
        failure={error ? <SetupFailure error={error} /> : null}
        onSubmit={submit}
      />
    </QuestionSheet>
  )
}

function requestOf(session: Session, { outPlayerId, inPlayerId, reason }: Exchange): SubstituteBetweenMatchesRequest {
  return { outPlayerId, inPlayerId: inPlayerId ?? undefined, reason, teamId: teamIdOf(session, outPlayerId) }
}

function teamIdOf({ teams }: Session, playerId: string | null): string | null {
  return teams.find(({ players }) => players.some(({ id }) => id === playerId))?.id ?? null
}
