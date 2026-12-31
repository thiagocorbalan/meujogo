import { applyMatchCommand, scoreOf, withinPlayedTime, type MatchChange, type MatchState } from "@meujogo/engines"
import type { MatchEvent, Score } from "@meujogo/shared"
import { idIn } from "./command-ids"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"
import { stateOf, withState } from "./match-state"
import type { NightSquad } from "../../lineup/squad"

/** What the server last said about the match. */
export type ServerState = {
  readonly match: ReceivedMatch
  /** Of the session, and not of the match. Missing until the session is read. */
  readonly assistsEnabled: boolean | undefined
  /** Who can come in. Missing until somebody is about to. */
  readonly squad?: NightSquad | undefined
}

export type PendingCommand = {
  readonly command: GatewayCommand
  /** When it was given, by the clock of the server. */
  readonly givenAtMs: number
}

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

/** Whether the engines take the command as one that is already in the match of the server. */
export function isInMatch({ match, assistsEnabled, squad }: ServerState, pending: PendingCommand): boolean {
  const { command } = pending
  // The engines have nothing to undo in a match that does not have the event yet.
  if (command.type === "undo") return match.voidedEventIds.includes(command.targetId)
  const state = stateOf(match, assistsEnabled, squad?.fieldPlayersPerTeam)
  const change = changeOf(state, pending, match)
  return change.accepted && change.state === state
}

/** Without an answer for the end of the match, which only the server gives. */
export function changeOf(state: MatchState, { command, givenAtMs }: PendingCommand, match: ReceivedMatch): MatchChange {
  if (command.type === "finish" || isVoided(command, match)) return { accepted: true, state }
  return applyMatchCommand(state, command, Math.max(givenAtMs, Date.parse(match.serverNow)))
}

/** The engines are not told about the events that the server no longer counts, and would take it for a new one. */
export function isVoided(command: GatewayCommand, { voidedEventIds }: ReceivedMatch): boolean {
  const id = idIn(command)
  return id !== null && voidedEventIds.includes(id)
}

function applyPending(match: ReceivedMatch) {
  return (state: MatchState, pending: PendingCommand): MatchState => {
    const change = changeOf(state, pending, match)
    return change.accepted ? change.state : state
  }
}
