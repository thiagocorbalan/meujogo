import { scoreOf, type MatchEvent as EngineEvent, type MatchState, type MatchStay } from "@meujogo/engines"
import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"
import type { ReceivedMatch } from "./match-gateway"
import { clockOf } from "./match-time"

/** A match as the engines read it. Who is in the contract is on the field since the start. */
export function stateOf(match: Match, assistsEnabled = false): MatchState {
  const { a, b } = match.teams
  return {
    teams: { teamAId: a.id, teamBId: b.id },
    stays: [...staysOf(a), ...staysOf(b)],
    events: match.events.map((event) => ({ ...event, clientEventId: event.id, isVoided: false })),
    clock: clockOf(match),
    assistsEnabled,
    undoableEventId: match.undoableEventId,
  }
}

/** The same match, with what the engines did to it. */
export function withState(match: ReceivedMatch, { events, teams, clock, undoableEventId }: MatchState): ReceivedMatch {
  const voided = events.filter(({ isVoided }) => isVoided)
  return {
    ...match,
    events: events.filter(({ isVoided }) => !isVoided).map((event) => eventOf(event, match.events)),
    voidedEventIds: [...match.voidedEventIds, ...voided.map(({ clientEventId }) => clientEventId)],
    undoableEventId,
    score: scoreOf(events, teams),
    pauses: clock.pauses.map(({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: new Date(pausedAt).toISOString(),
      resumedAt: resumedAt === null ? null : new Date(resumedAt).toISOString(),
    })),
  }
}

function staysOf({ id, players }: MatchTeam): MatchStay[] {
  return players.map((player) => ({ playerId: player.id, teamId: id, role: player.role, enteredAtS: 0, leftAtS: null }))
}

function eventOf(event: EngineEvent, received: readonly MatchEvent[]): MatchEvent {
  const { clientEventId: id, minuteS, teamId, playerId } = event
  // One that the server does not have yet can only be from this device.
  const recordedByMe = received.find((one) => one.id === id)?.recordedByMe ?? true
  const recorded = { id, minuteS, teamId, playerId, recordedByMe }
  switch (event.type) {
    case "goal":
      return { ...recorded, type: event.type, isPenalty: event.isPenalty, relatedPlayerId: event.relatedPlayerId }
    case "own_goal":
      return { ...recorded, type: event.type, relatedPlayerId: null }
    case "missed_penalty":
      return { ...recorded, type: event.type, result: event.result, relatedPlayerId: event.relatedPlayerId }
  }
}
