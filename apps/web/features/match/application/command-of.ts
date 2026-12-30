import type { RecordGoal, RecordMissedPenalty, RecordOwnGoal } from "@meujogo/engines"
import { serverTimeAt } from "../../../lib/server-clock"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"
import { openPauseOf, playedAt } from "./match-time"

/** What the operator asked for, before it has an identity and a time. */
export type MatchIntent =
  | Pick<RecordGoal, "type" | "playerId" | "isPenalty">
  | Pick<RecordOwnGoal, "type" | "playerId">
  | Pick<RecordMissedPenalty, "type" | "playerId" | "result">
  | { readonly type: "assist"; readonly goalEventId: string; readonly assistPlayerId: string }
  /** With the event that the person saw, because another one can be the last by the time it is sent. */
  | { readonly type: "undo"; readonly targetId: string }
  | { readonly type: "pause" | "resume" | "finish" }

export type EventIntent = Extract<MatchIntent, { playerId: string }>

export function isEventIntent(intent: MatchIntent): intent is EventIntent {
  return "playerId" in intent
}

type AskedAt = {
  match: ReceivedMatch
  /** By the clock of the device. */
  momentMs: number
  clientEventId: string
}

/** `null` when the clock of the match already is as it was asked to be. */
export function commandOf(intent: MatchIntent, { match, momentMs, clientEventId }: AskedAt): GatewayCommand | null {
  switch (intent.type) {
    case "assist":
    case "undo":
      return intent
    case "finish":
      return { type: "finish" }
    case "pause":
      if (openPauseOf(match)) return null
      return { type: "pause", clientEventId, playedS: playedAt(match, momentMs) }
    case "resume":
      return resumeOf(match, momentMs)
    default:
      return {
        ...intent,
        clientEventId,
        playedS: playedAt(match, momentMs),
        seenPauses: match.pauses.map((pause) => pause.clientEventId),
      }
  }
}

/** Ends the pause that is open, whichever device it came from. */
function resumeOf(match: ReceivedMatch, momentMs: number): GatewayCommand | null {
  const pause = openPauseOf(match)
  if (!pause) return null
  const pausedMs = serverTimeAt(match, momentMs) - Date.parse(pause.pausedAt)
  return {
    type: "resume",
    clientEventId: pause.clientEventId,
    playedS: playedAt(match, momentMs),
    pausedForS: Math.max(0, Math.floor(pausedMs / 1000)),
  }
}
