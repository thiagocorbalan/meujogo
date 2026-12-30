import { useEffect, useState } from "react"
import type { MatchTeam } from "@meujogo/shared"
import { toast, toastNotice } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import type { MatchIntent } from "../application/command-of"
import type { MatchCommands } from "../application/create-match-commands"
import type { ReceivedMatch } from "../application/match-gateway"
import { noticeOf, playerNameIn } from "./match-texts"

/** How long it waits for who gave the assist. */
export const ASSIST_STEP_MS = 5000

type Notice = string | number
type AssistStep = { goalEventId: string; scorerId: string; teamId: string; notice: Notice }
type EventIntent = Extract<MatchIntent, { playerId: string }>

export type Scoring = ReturnType<typeof useScoring>

type ScoringOptions = { match: ReceivedMatch; assistsEnabled: boolean; submit: MatchCommands["submit"] }

/** Records what happens on the field, tells it, and asks for the assist of the last goal. */
export function useScoring({ match, assistsEnabled, submit }: ScoringOptions) {
  const [step, setStep] = useState<AssistStep | null>(null)
  const goalEventId = step?.goalEventId

  useEffect(() => {
    if (!goalEventId) return
    const timer = setTimeout(() => setStep(null), ASSIST_STEP_MS)
    return () => clearTimeout(timer)
  }, [goalEventId])

  /** `null` when there was nothing to record. */
  function record(intent: EventIntent): { eventId: string; notice: Notice } | null {
    const text = noticeOf(intent, playerNameIn(match, intent.playerId))
    const submission = submit(intent)
    if (submission.status !== "sent" || !("clientEventId" in submission.command)) return null
    const notice = showNotice(text, submission.settled)
    setStep(null)
    return { eventId: submission.command.clientEventId, notice }
  }

  function scoreGoal(playerId: string): boolean {
    const recorded = record({ type: "goal", playerId, isPenalty: false })
    if (!recorded) return false
    const team = teamsOf(match).find(({ players }) => players.some(({ id }) => id === playerId))
    if (assistsEnabled && team && team.players.length > 1) {
      setStep({ goalEventId: recorded.eventId, scorerId: playerId, teamId: team.id, notice: recorded.notice })
    }
    return true
  }

  function chooseAssist(assistPlayerId: string): void {
    if (!step) return
    const submission = submit({ type: "assist", goalEventId: step.goalEventId, assistPlayerId })
    if (submission.status === "sent") {
      const [scorer, assistant] = [step.scorerId, assistPlayerId].map((id) => playerNameIn(match, id))
      showNotice(`Gol de ${scorer ?? ""}, assistência de ${assistant ?? ""}`, submission.settled, step.notice)
    }
    setStep(null)
  }

  // A goal that did not work leaves the match, and takes its question with it.
  const isAsking = match.events.some(({ id }) => id === goalEventId)
  return {
    record: (intent: EventIntent) => record(intent) !== null,
    scoreGoal,
    chooseAssist,
    skipAssist: () => setStep(null),
    assistStep: isAsking ? step : null,
  }
}

function showNotice(text: string, settled: Promise<{ isDone: boolean }>, id?: Notice): Notice {
  const notice = toastNotice(text, { icon: iconPath("goal"), id })
  void settled.then(({ isDone }) => (isDone ? undefined : toast.dismiss(notice)))
  return notice
}

function teamsOf({ teams }: ReceivedMatch): MatchTeam[] {
  return [teams.a, teams.b]
}
