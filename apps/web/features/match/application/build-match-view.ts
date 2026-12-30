import { applyMatchCommand, type MatchChange, type MatchState } from "@meujogo/engines"
import type { GatewayCommand, ReceivedMatch } from "./match-gateway"
import { stateOf, withState } from "./match-state"

/** What the server last said about the match. */
export type ServerState = {
  readonly match: ReceivedMatch
  /** Of the session, and not of the match. Missing until the session is read. */
  readonly assistsEnabled: boolean | undefined
}

export type PendingCommand = {
  readonly command: GatewayCommand
  /** When it was given, by the clock of the server. */
  readonly givenAtMs: number
}

/** The match as the operator sees it: the last one of the server, with the commands that it did not answer yet. */
export function buildMatchView(server: ServerState, pending: readonly PendingCommand[]): ReceivedMatch {
  const { match, assistsEnabled } = server
  if (pending.length === 0) return match
  return withState(match, pending.reduce(applyPending(match), stateOf(match, assistsEnabled)))
}

/** Whether the engines take the command as one that is already in the match of the server. */
export function isInMatch({ match, assistsEnabled }: ServerState, pending: PendingCommand): boolean {
  const state = stateOf(match, assistsEnabled)
  const change = changeOf(state, pending, match)
  return change.accepted && change.state === state
}

/** Without an answer for the end of the match, which only the server gives. */
export function changeOf(state: MatchState, { command, givenAtMs }: PendingCommand, match: ReceivedMatch): MatchChange {
  if (command.type === "finish") return { accepted: true, state }
  return applyMatchCommand(state, command, Math.max(givenAtMs, Date.parse(match.serverNow)))
}

function applyPending(match: ReceivedMatch) {
  return (state: MatchState, pending: PendingCommand): MatchState => {
    const change = changeOf(state, pending, match)
    return change.accepted ? change.state : state
  }
}
