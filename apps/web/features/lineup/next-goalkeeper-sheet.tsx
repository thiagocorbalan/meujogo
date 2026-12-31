import { useEffect, useState } from "react"
import { teamDefendedBy } from "@meujogo/engines"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { codeOf } from "../../lib/api-client"
import { readAgain } from "../../lib/read-again"
import { QuestionSheet } from "../forms/question-sheet"
import {
  isInNextGoal,
  useChangeNextGoalkeeper,
  useLanded,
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
import { GOALKEEPER_CHANGED_TEXT, inGoalText } from "./lineup-texts"
import type { LineupDialogProps } from "./next-lineup"
import { squadOf } from "./squad"
import { SquadPending } from "./squad-pending"
import { useSquadReading } from "./use-squad-reading"
import { nameAmong } from "./who-comes-in"

type NextGoalkeeperSheetProps = LineupDialogProps & { pair: Pair }

const NO_GOALS: Goals = { goalkeepers: [], availableGoalkeepers: [], missingGoalkeepers: [] }

/** Mounted again each time that it opens. */
export function NextGoalkeeperSheet({
  slug,
  session,
  email,
  pair,
  isOpen,
  begin,
  follow,
  unsavedChangeRef,
  onClose,
  finalFocus,
}: NextGoalkeeperSheetProps) {
  const queryClient = useQueryClient()
  const pairKey = `${pair.teamAId} ${pair.teamBId}`
  const goalsQuery = nextGoalsQuery(slug, session.id, pair)
  const reading = useSquadReading({
    slug,
    sessionId: session.id,
    email,
    unsaved: "O goleiro não mudou.",
    readMore: () => readAgain(queryClient, goalsQuery),
    subject: pairKey,
  })
  const { data } = useQuery({ ...goalsQuery, enabled: reading.players !== undefined, staleTime: Infinity })
  const isRead = reading.players !== undefined && data?.goals != null
  const players = reading.players ?? []
  const goals = (isRead && data.goals) || NO_GOALS
  const saving = useChangeNextGoalkeeper(slug, session.id, email)
  const [chosen, setChosen] = useState<{ pairKey: string; draft: GoalkeeperDraft }>({ pairKey, draft: {} })
  // A goal is of the two teams that it was chosen for.
  const draft = chosen.pairKey === pairKey ? chosen.draft : {}
  const setDraft = (next: GoalkeeperDraft) => setChosen({ pairKey, draft: next })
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
  useEffect(() => {
    if (!error) unsavedChangeRef.current = null
  }, [error, unsavedChangeRef])
  const failure =
    codeOf(error) === "second_goalkeeper" ? (
      <ErrorMessage>{GOALKEEPER_CHANGED_TEXT}</ErrorMessage>
    ) : error ? (
      <SetupFailure error={error} />
    ) : null
  const keeperNow = steps.goals.find(({ key }) => key === draft.goalKey)?.keeper
  // Refused because it is no longer who the person saw: the goal is chosen again, with who is in it now.
  if (isRead && error && !saving.isLastLost && draft.goalKey !== undefined && keeperNow?.id !== draft.keeper?.id) setDraft({})

  function submit({ goal, inPlayerId, replacementPlayerId }: GoalkeeperChange) {
    // The sheet can still be tapped on its way out.
    if (!isOpen || !begin()) return
    const { slot, keeper } = goal
    saving.write(
      {
        request: { slot, outPlayerId: keeper?.id, inPlayerId, replacementPlayerId, nextMatch: pair },
        doneText: `${inGoalText(nameAmong(steps.candidatesFor(goal), inPlayerId), goal.name)}.`,
        onFailure: (text) => {
          unsavedChangeRef.current = text
        },
        onAnswer: follow([teamDefendedBy(slot, pair) ?? null]),
      },
      { onSuccess: onClose }
    )
  }

  return (
    <QuestionSheet
      isOpen={isOpen}
      step={isRead ? `${draft.goalKey ?? ""} ${goalkeeperStepOf(steps)}` : "pending"}
      onClose={() => {
        if (!isPending) onClose()
      }}
      finalFocus={finalFocus}
    >
      {isRead ? (
        <GoalkeeperSteps
          {...steps}
          onDraft={(next) => {
            saving.reset()
            setDraft(next)
          }}
          // A match does not start with the line one short.
          canPlayShort={false}
          isSaving={isPending}
          failure={failure}
          onSubmit={submit}
        />
      ) : (
        <SquadPending title="Trocar goleiro" reading={reading} />
      )}
    </QuestionSheet>
  )
}
