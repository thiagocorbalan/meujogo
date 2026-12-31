import { useState } from "react"
import { teamDefendedBy } from "@meujogo/engines"
import type { AttendancePlayer } from "@meujogo/shared"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { readAgain } from "../../lib/read-again"
import { QuestionSheet } from "../forms/question-sheet"
import {
  isInNextGoal,
  useChangeNextGoalkeeper,
  useLanded,
  type LineupWriting,
  type NextGoalkeeperRequest,
} from "../sessions/lineup-writes"
import { nextGoalsQuery } from "../sessions/next-match-queries"
import type { Pair } from "../sessions/next-match-view"
import { goalKeyOf } from "../sessions/setup-draft"
import { SetupFailure } from "../sessions/setup-failure"
import { nextGoalSections, nextLineSections, type Goals } from "./between-matches"
import { goalOptions } from "./goal-options"
import {
  GoalkeeperSteps,
  goalkeeperStepOf,
  type GoalkeeperChange,
  type GoalkeeperDraft,
  type GoalOption,
} from "./goalkeeper-steps"
import { inGoalText } from "./lineup-texts"
import type { LineupDialogProps } from "./next-lineup"
import { squadOf } from "./squad"
import { SquadPending } from "./squad-pending"
import { useSquadReading } from "./use-squad-reading"
import { nameAmong } from "./who-comes-in"

type NextGoalkeeperSheetProps = LineupDialogProps & { pair: Pair }

/** Mounted again each time that it opens. */
export function NextGoalkeeperSheet(props: NextGoalkeeperSheetProps) {
  const { slug, session, email, pair } = props
  // Out of what starts over with other teams, so that a failure is still told.
  const saving = useChangeNextGoalkeeper(slug, session.id, email)
  return <GoalkeepersOfPair key={`${pair.teamAId} ${pair.teamBId}`} {...props} saving={saving} />
}

type GoalkeepersOfPairProps = NextGoalkeeperSheetProps & { saving: LineupWriting<NextGoalkeeperRequest> }

function GoalkeepersOfPair(props: GoalkeepersOfPairProps) {
  const { slug, session, email, pair, isOpen, onClose, finalFocus } = props
  const queryClient = useQueryClient()
  const goalsQuery = nextGoalsQuery(slug, session.id, pair)
  const reading = useSquadReading({
    slug,
    sessionId: session.id,
    email,
    unsaved: "O goleiro não mudou.",
    readMore: () => readAgain(queryClient, goalsQuery),
  })
  const { players } = reading
  const { data } = useQuery({ ...goalsQuery, enabled: players !== undefined, staleTime: Infinity })
  if (players && data?.goals) return <GoalkeeperChangeSheet {...props} players={players} goals={data.goals} />
  return (
    <QuestionSheet isOpen={isOpen} step="pending" onClose={onClose} finalFocus={finalFocus}>
      <SquadPending title="Trocar goleiro" reading={reading} />
    </QuestionSheet>
  )
}

type GoalkeeperChangeSheetProps = GoalkeepersOfPairProps & { players: readonly AttendancePlayer[]; goals: Goals }

function GoalkeeperChangeSheet({
  session,
  pair,
  saving,
  players,
  goals,
  isOpen,
  begin,
  follow,
  onClose,
  finalFocus,
}: GoalkeeperChangeSheetProps) {
  const [draft, setDraft] = useState<GoalkeeperDraft>({})
  const { teams, config } = session
  const { goalkeeperMode } = config
  const night = {
    ...{ pair, goals, players, teams },
    squad: squadOf({ goalkeeperMode, players }, { reservedGoalkeeperIds: [] }),
  }
  const steps = {
    draft,
    goals: goalOptions({
      mode: goalkeeperMode,
      field: pair,
      teams,
      keeperOf: (slot) => goals.goalkeepers.find((one) => goalKeyOf(one.slot) === goalKeyOf(slot))?.player,
    }),
    candidatesFor: (goal: GoalOption) => nextGoalSections(night, goal),
    replacementsFor: (goal: GoalOption, inPlayerId: string) => nextLineSections(night, goal, inPlayerId),
  }

  useLanded(saving, (request) => isInNextGoal(goals, pair, request), onClose)

  const { error, isPending } = saving
  const keeperNow = steps.goals.find(({ key }) => key === draft.goalKey)?.keeper
  // Refused because it is no longer who the person saw: the goal is chosen again, with who is in it now.
  if (error && !saving.isLastLost && draft.goalKey !== undefined && keeperNow?.id !== draft.keeper?.id) setDraft({})

  function submit({ goal, inPlayerId, replacementPlayerId }: GoalkeeperChange) {
    // The sheet can still be tapped on its way out.
    if (!isOpen || !begin()) return
    const { slot, keeper } = goal
    saving.write(
      {
        request: { slot, outPlayerId: keeper?.id, inPlayerId, replacementPlayerId, nextMatch: pair },
        doneText: `${inGoalText(nameAmong(steps.candidatesFor(goal), inPlayerId), goal.name)}.`,
        onAnswer: follow([teamDefendedBy(slot, pair) ?? null]),
      },
      { onSuccess: onClose }
    )
  }

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={`${draft.goalKey ?? ""} ${goalkeeperStepOf(steps)}`}
      onClose={() => {
        if (!isPending) onClose()
      }}
      finalFocus={finalFocus}
    >
      <GoalkeeperSteps
        {...steps}
        onDraft={(chosen) => {
          saving.reset()
          setDraft(chosen)
        }}
        // A match does not start with the line one short.
        canPlayShort={false}
        isSaving={isPending}
        failure={error ? <SetupFailure error={error} /> : null}
        onSubmit={submit}
      />
    </QuestionSheet>
  )
}
