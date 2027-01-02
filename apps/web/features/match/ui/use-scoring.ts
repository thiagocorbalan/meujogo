import { useEffect, useEffectEvent, useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import { isOfLineup, type EventIntent, type LineupIntent } from "../application/command-of"
import { assistantsOf, teamOfPlayer } from "../application/on-field"
import { eventIcon } from "./event-icon"
import { lineupNoticeOf, noticeOf, playerNameIn, subjectIdOf, undoneText } from "./match-texts"
import { useEventNotice, type Notice } from "./use-event-notice"
import type { OpenMatchView } from "./use-open-match"

/** How long it waits for who gave the assist. */
export const ASSIST_STEP_MS = 5000

type Goal = { goalEventId: string; scorerId: string; notice?: Notice }

export type Scoring = ReturnType<typeof useScoring>

type ScoringOptions = Pick<OpenMatchView, "match" | "assistsEnabled" | "squad" | "submit" | "capabilities">

/** Records what happens on the field, tells it, and asks for the assist of the last goal. */
export function useScoring({ match, assistsEnabled, squad, submit, capabilities }: ScoringOptions) {
  const [step, setStep] = useState<Goal | null>(null)
  const goalEventId = step?.goalEventId
  const notices = useEventNotice({ match, submit, capabilities })

  // A goal that did not work leaves the match, and takes its question with it.
  const askedGoal = match.events.find(({ id, relatedPlayerId }) => id === goalEventId && relatedPlayerId === null)

  function skipAssist(): void {
    if (askedGoal) notices.offerAgain(askedGoal.id)
    setStep(null)
  }

  const giveUp = useEffectEvent(skipAssist)
  useEffect(() => {
    if (!goalEventId) return
    const timer = setTimeout(() => giveUp(), ASSIST_STEP_MS)
    return () => clearTimeout(timer)
  }, [goalEventId])

  /** `null` when there was nothing to record. The notice of a goal outlives the question that covers it. */
  function record(intent: EventIntent | LineupIntent, asksAssist = false): { eventId: string; notice: Notice } | null {
    const known = { ...match, people: [...match.people, ...(squad?.players ?? [])] }
    const name = playerNameIn(known, subjectIdOf(intent))
    const submission = submit(intent)
    if (submission.status !== "sent" || !("clientEventId" in submission.command)) return null
    const { settled, command } = submission
    const told = {
      eventId: command.clientEventId,
      text: isOfLineup(intent) ? lineupNoticeOf(known, intent) : noticeOf(intent, name),
      undoneText: undoneText(intent, name),
      icon: eventIcon(intent),
    }
    const notice = notices.offerUndo(told, settled, { durationMs: asksAssist ? 2 * ASSIST_STEP_MS : undefined })
    setStep(null)
    return { eventId: command.clientEventId, notice }
  }

  function scoreGoal(playerId: string): boolean {
    const team = teamOfPlayer(match, playerId)
    const asksAssist = Boolean(assistsEnabled && team && assistantsOf(match, { teamId: team.id, playerId }).length > 0)
    const recorded = record({ type: "goal", playerId, isPenalty: false }, asksAssist)
    if (!recorded) return false
    if (asksAssist) setStep({ goalEventId: recorded.eventId, scorerId: playerId, notice: recorded.notice })
    return true
  }

  function completeAssist({ goalEventId, scorerId, notice }: Goal, assistPlayerId: string): void {
    const submission = submit({ type: "assist", goalEventId, assistPlayerId })
    if (submission.status !== "sent") return
    const goal: EventIntent = { type: "goal", playerId: scorerId, isPenalty: false }
    const icon = eventIcon(goal)
    const scorer = playerNameIn(match, scorerId)
    const text = `Gol de ${scorer}, assistência de ${playerNameIn(match, assistPlayerId)}`
    if (goalEventId !== match.undoableEventId) return void notices.tell(text, icon, submission.settled, notice)
    notices.offerUndo({ eventId: goalEventId, text, undoneText: undoneText(goal, scorer), icon }, submission.settled, { id: notice })
  }

  function undo(event: MatchEvent): void {
    notices.undo(event.id, undoneText(event, playerNameIn(match, event.playerId)), eventIcon(event))
  }

  function chooseAssist(assistPlayerId: string): void {
    if (step) completeAssist(step, assistPlayerId)
    setStep(null)
  }

  return {
    record: (intent: EventIntent | LineupIntent) => record(intent) !== null,
    scoreGoal,
    completeAssist,
    undo,
    chooseAssist,
    skipAssist,
    /** Whose assist is being asked for. */
    askedGoal,
  }
}
