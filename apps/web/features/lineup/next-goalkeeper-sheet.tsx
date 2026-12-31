import { useState } from "react"
import { teamDefendedBy } from "@meujogo/engines"
import type { AttendancePlayer } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { QuestionSheet } from "../forms/question-sheet"
import { squadOf } from "./squad"
import { attendanceQuery } from "../sessions/attendance-queries"
import { isInGoal, useChangeNextGoalkeeper, useLanded } from "../sessions/lineup-writes"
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
import { SquadPending } from "./squad-pending"
import { useSquadReading } from "./use-squad-reading"
import { nameAmong } from "./who-comes-in"

type NextGoalkeeperSheetProps = LineupDialogProps & { pair: Pair }

/** Mounted again each time that it opens. */
export function NextGoalkeeperSheet({ pair, ...props }: NextGoalkeeperSheetProps) {
  const { slug, session, email, isOpen, onClose, finalFocus } = props
  const reading = useSquadReading({ slug, sessionId: session.id, email, unsaved: "O goleiro não mudou." })
  const { data } = useQuery({ ...attendanceQuery(slug, session.id), enabled: false })
  const goals = useQuery({ ...nextGoalsQuery(slug, session.id, pair), enabled: reading.isRead })
  if (data && goals.data?.goals) {
    return <GoalkeeperChangeSheet {...props} pair={pair} players={data.players} goals={goals.data.goals} />
  }

  const pending = {
    ...reading,
    error: reading.error ?? goals.error,
    retry: () => (reading.isRead ? void goals.refetch() : reading.retry()),
  }
  return (
    <QuestionSheet isOpen={isOpen} step="pending" onClose={onClose} finalFocus={finalFocus}>
      <SquadPending title="Trocar goleiro" reading={pending} />
    </QuestionSheet>
  )
}

type GoalkeeperChangeSheetProps = NextGoalkeeperSheetProps & { players: readonly AttendancePlayer[]; goals: Goals }

function GoalkeeperChangeSheet({
  slug,
  session,
  email,
  pair,
  players,
  goals,
  isOpen,
  begin,
  follow,
  onClose,
  finalFocus,
}: GoalkeeperChangeSheetProps) {
  const [draft, setDraft] = useState<GoalkeeperDraft>({})
  /** As told once it is saved. */
  const [doneText, setDoneText] = useState("")
  const saving = useChangeNextGoalkeeper(slug, session.id, email)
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

  useLanded(saving.lost !== null && isInGoal(goals, saving.lost), () => {
    toast.success(doneText)
    onClose()
  })

  function submit({ goal, inPlayerId, replacementPlayerId }: GoalkeeperChange) {
    // The sheet can still be tapped on its way out.
    if (!isOpen || !begin()) return
    const { slot, keeper } = goal
    const text = `${inGoalText(nameAmong(steps.candidatesFor(goal), inPlayerId), goal.name)}.`
    const endWrite = follow([teamDefendedBy(slot, pair) ?? null])
    setDoneText(text)
    saving.mutate(
      { slot, outPlayerId: keeper?.id, inPlayerId, replacementPlayerId, nextMatch: pair },
      {
        onSuccess: () => {
          toast.success(text)
          onClose()
        },
        onSettled: endWrite,
      }
    )
  }

  const { error, isPending } = saving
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
