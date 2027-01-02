import { compareIds } from "../compare-ids.ts"
import { firstTeamIn } from "../first-team-in.ts"
import type { MatchStay } from "../match/types.ts"
import { recordOf } from "../standings/team-record.ts"
import { countedEvents, type CountedEvent } from "./counted-events.ts"
import type { PlayedMatch, PlayerStats } from "./types.ts"
import { assertPlayedMatches } from "./validation.ts"

export interface PlayerStatsInput {
  /** Only the finished ones, of one night or of many. */
  readonly matches: readonly PlayedMatch[]
}

/** One for each player who was on the field, ordered by id. */
export function playerStats({ matches }: PlayerStatsInput): PlayerStats[] {
  assertPlayedMatches(matches)
  const byPlayer = new Map<string, PlayerStats[]>()
  for (const stats of matches.flatMap(statsInMatch)) {
    const known = byPlayer.get(stats.playerId)
    if (known) known.push(stats)
    else byPlayer.set(stats.playerId, [stats])
  }
  return [...byPlayer]
    .map(([playerId, parts]) => totalOf(playerId, parts))
    .sort((one, other) => compareIds(one.playerId, other.playerId))
}

function statsInMatch(match: PlayedMatch): PlayerStats[] {
  const events = countedEvents(match.events)
  const playerIds = new Set(match.stays.map(({ playerId }) => playerId))
  return [...playerIds].flatMap((playerId) => {
    const stays = match.stays.filter((stay) => stay.playerId === playerId)
    const teamId = firstTeamIn(stays)
    if (teamId === undefined) return []
    const { matches, wins, draws, losses, points } = recordOf(teamId, [match])
    return [
      {
        ...{ playerId, matches, wins, draws, losses, points },
        ...eventNumbersOf(playerId, events),
        playedS: secondsOnField(stays, match.playedS),
      },
    ]
  })
}

function eventNumbersOf(playerId: string, events: readonly CountedEvent[]) {
  const own = events.filter((event) => event.playerId === playerId)
  const goals = own.filter(({ type }) => type === "goal").length
  const penaltyGoals = own.filter(
    (event) => event.type === "goal" && event.isPenalty
  ).length
  const missed = own.filter(({ type }) => type === "missed_penalty").length
  return {
    goals,
    penaltyGoals,
    assists: events.filter(
      ({ type, relatedPlayerId }) =>
        type === "goal" && relatedPlayerId === playerId
    ).length,
    ownGoals: own.filter(({ type }) => type === "own_goal").length,
    penaltiesTaken: penaltyGoals + missed,
    penaltiesScored: penaltyGoals,
  }
}

function secondsOnField(stays: readonly MatchStay[], playedS: number): number {
  return stays.reduce(
    (total, { enteredAtS, leftAtS }) =>
      // When the clock goes back, an entry may be later than the end of the match.
      total + Math.max(0, (leftAtS ?? playedS) - enteredAtS),
    0
  )
}

function totalOf(playerId: string, parts: readonly PlayerStats[]): PlayerStats {
  const sum = (key: Exclude<keyof PlayerStats, "playerId">) =>
    parts.reduce((total, part) => total + part[key], 0)
  return {
    playerId,
    matches: sum("matches"),
    wins: sum("wins"),
    draws: sum("draws"),
    losses: sum("losses"),
    points: sum("points"),
    goals: sum("goals"),
    penaltyGoals: sum("penaltyGoals"),
    assists: sum("assists"),
    ownGoals: sum("ownGoals"),
    penaltiesTaken: sum("penaltiesTaken"),
    penaltiesScored: sum("penaltiesScored"),
    playedS: sum("playedS"),
  }
}
