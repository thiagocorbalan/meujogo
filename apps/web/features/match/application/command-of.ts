import type {
  ChangeGoalkeeperInMatch,
  Injure,
  LineupCommand,
  MatchCommand,
  RecordGoal,
  RecordMissedPenalty,
  RecordOwnGoal,
  Substitute,
} from "@meujogo/engines"
import type { ReceivedMatch } from "./match-gateway"
import { openPauseOf, playedAt } from "./match-time"
import { squadOf, type NightSquad } from "../../lineup/squad"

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
  | { readonly type: "pause" | "resume" }
  | { readonly type: "finish" }

/** Every one but the end of the match, which only the server gives. */
export type CommandIntent = Exclude<MatchIntent, { type: "finish" }>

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
  /** By the clock of the server. */
  atMs: number
  clientEventId: string
  /** Missing until it is read, and then nobody can come in. */
  squad: NightSquad | undefined
}

/** `null` when the clock of the match already is as it was asked to be, or without what the command needs. */
export function commandOf(intent: CommandIntent, { match, atMs, clientEventId, squad }: AskedAt): MatchCommand | null {
  switch (intent.type) {
    case "assist":
    case "undo":
      return intent
    case "pause":
      if (openPauseOf(match)) return null
      return { type: "pause", clientEventId, playedS: playedAt(match, atMs) }
    case "resume":
      return resumeOf(match, atMs)
    case "substitution":
    case "injury":
    case "goalkeeper_change":
      return squad
        ? { ...intent, ...seenSecondOf(match, atMs), clientEventId, squad: squadOf(onlyWho(squad, intent), match) }
        : null
    default:
      return { ...intent, ...seenSecondOf(match, atMs), clientEventId }
  }
}

function seenSecondOf(match: ReceivedMatch, atMs: number) {
  return {
    playedS: playedAt(match, atMs),
    seenPauses: match.pauses.map(({ clientEventId }) => clientEventId),
  }
}

/** Ends the pause that is open, whichever device it came from. */
export function resumeOf(match: ReceivedMatch, atMs: number): Extract<MatchCommand, { type: "resume" }> | null {
  const pause = openPauseOf(match)
  if (!pause) return null
  return {
    type: "resume",
    clientEventId: pause.clientEventId,
    playedS: playedAt(match, atMs),
    pausedForS: Math.max(0, Math.floor((atMs - Date.parse(pause.pausedAt)) / 1000)),
  }
}

/** The engines ask only about who changes, and the command stays on the device until it is sent. */
function onlyWho({ players, ...squad }: NightSquad, intent: LineupIntent): NightSquad {
  const { outPlayerId, inPlayerId } = intent
  const replacementPlayerId = intent.type === "goalkeeper_change" ? intent.replacementPlayerId : undefined
  return { ...squad, players: players.filter(({ id }) => [outPlayerId, inPlayerId, replacementPlayerId].includes(id)) }
}
