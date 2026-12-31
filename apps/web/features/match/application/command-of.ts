import type {
  ChangeGoalkeeperInMatch,
  Injure,
  LineupCommand,
  RecordGoal,
  RecordMissedPenalty,
  RecordOwnGoal,
  Substitute,
} from "@meujogo/engines"
import { serverTimeAt } from "../../../lib/server-clock"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"
import { openPauseOf, playedAt } from "./match-time"
import { matchSquadOf, type NightSquad } from "../../lineup/squad"

/** What the operator asked for, before it has an identity and a time. */
export type MatchIntent =
  | Pick<RecordGoal, "type" | "playerId" | "isPenalty">
  | Pick<RecordOwnGoal, "type" | "playerId">
  | Pick<RecordMissedPenalty, "type" | "playerId" | "result">
  | Pick<Substitute, "type" | "outPlayerId" | "inPlayerId" | "reason" | "isTemporary">
  | Pick<Injure, "type" | "outPlayerId" | "inPlayerId">
  | Pick<ChangeGoalkeeperInMatch, "type" | "slot" | "outPlayerId" | "inPlayerId" | "replacementPlayerId">
  | { readonly type: "assist"; readonly goalEventId: string; readonly assistPlayerId: string }
  /** With the event that the person saw, because another one can be the last by the time it is sent. */
  | { readonly type: "undo"; readonly targetId: string }
  | { readonly type: "pause" | "resume" | "finish" }

export type EventIntent = Extract<MatchIntent, { playerId: string }>

export function isEventIntent(intent: MatchIntent): intent is EventIntent {
  return "playerId" in intent
}

/** Changes who is on the field. */
export type LineupIntent = Extract<MatchIntent, { type: LineupCommand["type"] }>

/** Of what was asked for, sent or recorded. */
export function isOfLineup<One extends { readonly type: string }>(
  one: One
): one is Extract<One, { type: LineupCommand["type"] }> {
  const { type } = one
  return type === "substitution" || type === "injury" || type === "goalkeeper_change"
}

type AskedAt = {
  match: ReceivedMatch
  /** By the clock of the device. */
  momentMs: number
  clientEventId: string
  /** Missing until it is read, and then nobody can come in. */
  squad: NightSquad | undefined
}

/** `null` when the clock of the match already is as it was asked to be, or without what the command needs. */
export function commandOf(intent: MatchIntent, { match, momentMs, clientEventId, squad }: AskedAt): GatewayCommand | null {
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
    case "substitution":
    case "injury":
    case "goalkeeper_change":
      return squad ? { ...intent, ...seenSecondOf(match, momentMs), clientEventId, squad: matchSquadOf(squad, match) } : null
    default:
      return { ...intent, ...seenSecondOf(match, momentMs), clientEventId }
  }
}

function seenSecondOf(match: ReceivedMatch, momentMs: number) {
  return {
    playedS: playedAt(match, momentMs),
    seenPauses: match.pauses.map(({ clientEventId }) => clientEventId),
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
