import { applyMatchCommand, scoreOf, withinPlayedTime, type MatchChange, type MatchCommand, type MatchState } from "@meujogo/engines"
import type { MatchEvent, MatchPause, Score } from "@meujogo/shared"
import { idIn } from "./command-ids"
import type { GivenCommand } from "./command-queue"
import type { ReceivedMatch } from "./match-gateway"
import { stateOf, withState } from "./match-state"
import type { NightSquad } from "../../lineup/squad"

/** What the server last said about the match. */
export type ServerState = {
  readonly match: ReceivedMatch
  /** Of the session, and not of the match. Missing until the session is read. */
  readonly assistsEnabled: boolean | undefined
  /** Who can come in. Missing until somebody is about to. */
  readonly squad?: NightSquad | undefined
  /** Of the session too. */
  readonly gameStartsAt?: string | undefined
}

export type PendingCommand = Pick<GivenCommand, "command" | "givenAtMs">

/** The match as the operator sees it: the last one of the server, with the commands that it did not answer yet. */
export function buildMatchView(server: ServerState, pending: readonly PendingCommand[]): ReceivedMatch {
  return applyAll(server, pending, withinPlayedTime)
}

/** The same with every second as it was recorded, which is what the next command is checked against. */
export function recordedMatch(server: ServerState, pending: readonly PendingCommand[]): ReceivedMatch {
  return applyAll(server, pending, (state) => state)
}

function applyAll(
  { match, assistsEnabled, squad }: ServerState,
  pending: readonly PendingCommand[],
  finish: (state: MatchState) => MatchState
): ReceivedMatch {
  if (pending.length === 0) return match
  const state = pending.reduce(applyPending(match), stateOf(match, assistsEnabled, squad?.fieldPlayersPerTeam))
  return withState(match, finish(state), squad?.players)
}

export function scoreWithout(match: ReceivedMatch, eventId: MatchEvent["id"]): Score {
  const { events, teams } = stateOf(match)
  return scoreOf(events.filter(({ clientEventId }) => clientEventId !== eventId), teams)
}

export function changeOf(state: MatchState, { command, givenAtMs }: PendingCommand, match: ReceivedMatch): MatchChange {
  if (isVoided(command, match)) return { accepted: true, state }
  return applyMatchCommand(state, command, Math.max(givenAtMs, Date.parse(match.serverNow)))
}

/** The engines are not told about the events that the server no longer counts, and would take it for a new one. */
export function isVoided(command: MatchCommand, { voidedEventIds }: ReceivedMatch): boolean {
  const id = idIn(command)
  return id !== null && voidedEventIds.includes(id)
}

/** Whether the match already has what the command does. */
export function isRecorded({ command, givenAtMs }: PendingCommand, match: ReceivedMatch): boolean {
  if (isVoided(command, match)) return true
  switch (command.type) {
    case "undo":
      return match.voidedEventIds.includes(command.targetId)
    case "assist":
      return (
        match.voidedEventIds.includes(command.goalEventId) ||
        match.events.some(({ id, relatedPlayerId }) => id === command.goalEventId && relatedPlayerId !== null)
      )
    case "pause":
      return pauseWith(command.clientEventId, match) !== undefined || wasPausedAt(givenAtMs, match)
    case "resume": {
      const pause = pauseWith(command.clientEventId, match)
      if (pause) return pause.resumedAt !== null
      return wasPausedAt(givenAtMs - command.pausedForS * 1000, match) && !match.pauses.some(({ resumedAt }) => resumedAt === null)
    }
    default:
      return match.events.some(({ id }) => id === command.clientEventId)
  }
}

function pauseWith(id: string, { pauses }: ReceivedMatch): MatchPause | undefined {
  return pauses.find(({ clientEventId }) => clientEventId === id)
}

/** With the match already paused, the server takes another pause and keeps only the first one. */
function wasPausedAt(ms: number, { pauses }: ReceivedMatch): boolean {
  return pauses.some(({ pausedAt, resumedAt }) => Date.parse(pausedAt) <= ms && (resumedAt === null || ms <= Date.parse(resumedAt)))
}

function applyPending(match: ReceivedMatch) {
  return (state: MatchState, pending: PendingCommand): MatchState => {
    const change = changeOf(state, pending, match)
    return change.accepted ? change.state : state
  }
}
