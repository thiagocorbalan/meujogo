import { onField, scoreOf, type MatchEvent as EngineEvent, type MatchState } from "@meujogo/engines"
import type { Match, MatchEvent, MatchTeam, PlayerIdentity } from "@meujogo/shared"
import type { ReceivedMatch } from "./match-gateway"
import { clockOf } from "./match-time"

/** A match as the engines read it. Without `playersPerTeam`, only the server says whether somebody fits in the line. */
export function stateOf(match: Match, assistsEnabled = false, playersPerTeam: number | null = null): MatchState {
  const { a, b } = match.teams
  return {
    teams: { teamAId: a.id, teamBId: b.id },
    stays: match.participations,
    events: match.events.map((event) => ({ ...event, clientEventId: event.id, isVoided: false })),
    clock: clockOf(match),
    assistsEnabled,
    playersPerTeam,
    undoableEventId: match.undoableEventId,
  }
}

/** The same match, with what the engines did to it. Who came in since then is found in `squad`. */
export function withState(match: ReceivedMatch, state: MatchState, squad: readonly PlayerIdentity[] = []): ReceivedMatch {
  const { events, teams, clock, undoableEventId } = state
  const voided = events.filter(({ isVoided }) => isVoided)
  return {
    ...match,
    ...lineupOf(match, state, squad),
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

type Lineup = Pick<Match, "teams" | "participations" | "people">

function lineupOf(match: Match, state: MatchState, squad: readonly PlayerIdentity[]): Lineup {
  const { teams, people, participations } = match
  if (state.stays === participations) return { teams, people, participations }
  const known = new Set(people.map(({ id }) => id))
  const entered = new Set(state.stays.map(({ playerId }) => playerId).filter((id) => !known.has(id)))
  const everyone = [...people, ...squad.filter(({ id }) => entered.has(id))]
  const present = onField(state)
  const withPresent = (team: MatchTeam): MatchTeam => ({
    ...team,
    players: inShownOrder(
      team,
      present.flatMap(({ playerId, teamId, role }) => {
        const player = teamId === team.id ? everyone.find(({ id }) => id === playerId) : undefined
        return player ? [{ ...player, role }] : []
      })
    ),
  })
  return {
    teams: { a: withPresent(teams.a), b: withPresent(teams.b) },
    people: everyone,
    participations: [...state.stays],
  }
}

/** The goalkeeper first, and then who was already on the screen before who came in. */
function inShownOrder({ players: shown }: MatchTeam, players: MatchTeam["players"]): MatchTeam["players"] {
  const placeOf = ({ id, role }: MatchTeam["players"][number]) => {
    const index = shown.findIndex((one) => one.id === id)
    return role === "goalkeeper" ? -1 : index === -1 ? shown.length : index
  }
  return players.toSorted((one, other) => placeOf(one) - placeOf(other))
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
    case "substitution": {
      const { type, relatedPlayerId, reason, isTemporary } = event
      return { ...recorded, type, relatedPlayerId, reason, isTemporary }
    }
    case "injury":
      return { ...recorded, type: event.type, relatedPlayerId: event.relatedPlayerId }
    case "goalkeeper_change": {
      const { type, slot, relatedPlayerId, replacementPlayerId, isBetweenMatches } = event
      return { ...recorded, type, slot, relatedPlayerId, replacementPlayerId, isBetweenMatches }
    }
  }
}
