import { useEffect, useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import type { EventIntent } from "../application/command-of"
import type { MatchCommands } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { assistantsOf, teamOfPlayer } from "../application/on-field"
import { noticeOf, playerNameIn, undoneText } from "./match-texts"
import { useEventNotice, type Notice } from "./use-event-notice"

/** How long it waits for who gave the assist. */
export const ASSIST_STEP_MS = 5000

type Goal = { goalEventId: string; scorerId: string; notice?: Notice }
type AssistStep = Goal & { teamId: string }

export type Scoring = ReturnType<typeof useScoring>

type ScoringOptions = { match: ReceivedMatch; assistsEnabled: boolean | undefined; submit: MatchCommands["submit"] }

/** Records what happens on the field, tells it, and asks for the assist of the last goal. */
export function useScoring({ match, assistsEnabled, submit }: ScoringOptions) {
  const [step, setStep] = useState<AssistStep | null>(null)
  const goalEventId = step?.goalEventId
  const notices = useEventNotice(match, submit)

  useEffect(() => {
    if (!goalEventId) return
    const timer = setTimeout(() => setStep(null), ASSIST_STEP_MS)
    return () => clearTimeout(timer)
  }, [goalEventId])

  /** `null` when there was nothing to record. */
  function record(intent: EventIntent): { eventId: string; notice: Notice } | null {
    const name = playerNameIn(match, intent.playerId)
    const submission = submit(intent)
    if (submission.status !== "sent" || !("clientEventId" in submission.command)) return null
    const { settled, command } = submission
    const told = { eventId: command.clientEventId, text: noticeOf(intent, name), undoneText: undoneText(intent, name) }
    const notice = notices.offerUndo(told, settled)
    setStep(null)
    return { eventId: command.clientEventId, notice }
  }

  function scoreGoal(playerId: string): boolean {
    const recorded = record({ type: "goal", playerId, isPenalty: false })
    if (!recorded) return false
    const team = teamOfPlayer(match, playerId)
    if (assistsEnabled && team && assistantsOf(match, { teamId: team.id, playerId }).length > 0) {
      setStep({ goalEventId: recorded.eventId, scorerId: playerId, teamId: team.id, notice: recorded.notice })
    }
    return true
  }

  function completeAssist({ goalEventId, scorerId, notice }: Goal, assistPlayerId: string): void {
    const submission = submit({ type: "assist", goalEventId, assistPlayerId })
    if (submission.status !== "sent") return
    const goal: EventIntent = { type: "goal", playerId: scorerId, isPenalty: false }
    const scorer = playerNameIn(match, scorerId)
    const text = `Gol de ${scorer}, assistência de ${playerNameIn(match, assistPlayerId)}`
    if (goalEventId !== match.undoableEventId) return void notices.tell(text, submission.settled, notice)
    notices.offerUndo({ eventId: goalEventId, text, undoneText: undoneText(goal, scorer) }, submission.settled, notice)
  }

  function undo(event: MatchEvent): void {
    notices.undo(event.id, undoneText(event, playerNameIn(match, event.playerId)))
  }

  function chooseAssist(assistPlayerId: string): void {
    if (step) completeAssist(step, assistPlayerId)
    setStep(null)
  }

  // A goal that did not work leaves the match, and takes its question with it.
  const isAsking = match.events.some(({ id, relatedPlayerId }) => id === goalEventId && relatedPlayerId === null)
  return {
    record: (intent: EventIntent) => record(intent) !== null,
    scoreGoal,
    completeAssist,
    undo,
    chooseAssist,
    skipAssist: () => setStep(null),
    assistStep: isAsking ? step : null,
  }
}
