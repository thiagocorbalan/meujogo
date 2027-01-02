import {
  championPlayers,
  playerStats,
  rankScorers,
  scoreOf,
  type MatchEvent,
  type PlayedMatch,
  type PlayerStats,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import type { MatchSummary } from "../domain/match.js"
import { SessionNotClosedError } from "../domain/session-errors.js"
import type { RosterPlayer, RosterReader } from "./ports/attendance-roster.js"
import type {
  DayRankingReader,
  SessionStay,
} from "./ports/day-ranking-reader.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionResultReader } from "./ports/session-result-store.js"
import type { SessionRef } from "./session-ref.js"
import { championIdsOf } from "./session-result.js"

interface RankedPlayer extends Pick<PlayerStats, "matches" | "wins"> {
  readonly player: RosterPlayer
  /** Tied players share it. */
  readonly position: number
}

interface ChampionTeam {
  readonly teamId: string
  readonly players: readonly RosterPlayer[]
}

export interface DayRankingView {
  readonly scorers: readonly (RankedPlayer &
    Pick<PlayerStats, "goals" | "penaltyGoals">)[]
  readonly assists: readonly (RankedPlayer & Pick<PlayerStats, "assists">)[]
  readonly penalties: readonly {
    readonly player: RosterPlayer
    readonly taken: number
    readonly scored: number
    readonly saved: number
  }[]
  readonly ownGoals: readonly {
    readonly player: RosterPlayer
    readonly ownGoals: number
  }[]
  readonly champions: readonly ChampionTeam[]
}

interface Night {
  readonly championIds: readonly string[]
  readonly matches: readonly MatchSummary[]
  readonly stays: readonly SessionStay[]
  /** By the id of the match. */
  readonly events: ReadonlyMap<string, readonly MatchEvent[]>
  /** By name, which is the order of who ties. */
  readonly players: readonly RosterPlayer[]
}

interface PlayerNight {
  readonly player: RosterPlayer
  readonly stats: PlayerStats
}

interface PlayedNight {
  readonly matches: readonly PlayedMatch[]
  readonly stays: readonly SessionStay[]
}

/** What each player did in a closed session. The champions are the saved ones. */
export class GetDayRanking {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly results: SessionResultReader,
    private readonly matches: Pick<MatchReader, "listMatches">,
    private readonly ranking: DayRankingReader,
    private readonly rosters: RosterReader
  ) {}

  async execute(ref: SessionRef): Promise<DayRankingView> {
    return describeNight(await this.snapshot.inSnapshot(() => this.read(ref)))
  }

  private async read(ref: SessionRef): Promise<Night> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    if (session.status !== "closed") throw new SessionNotClosedError()
    const saved = await this.results.findResult(ref)
    if (!saved) throw new Error("Closed session without a result")
    return {
      championIds: championIdsOf(saved.standings),
      matches: await this.matches.listMatches(ref),
      stays: await this.ranking.listSessionStays(ref),
      events: await this.ranking.listSessionEvents(ref),
      players: (await this.rosters.read(ref)).players,
    }
  }
}

function describeNight(night: Night): DayRankingView {
  const { players, stays } = night
  const matches = playedMatchesOf(night)
  const stats = new Map(
    playerStats({ matches }).map((one) => [one.playerId, one])
  )
  const nights = players.flatMap((player): PlayerNight[] => {
    const own = stats.get(player.id)
    return own ? [{ player, stats: own }] : []
  })
  const rankBy = (key: "goals" | "assists") =>
    rankPlayers(nights, key, { matches, stays })
  return {
    scorers: rankBy("goals").map(({ stats, ...ranked }) => ({
      ...ranked,
      goals: stats.goals,
      penaltyGoals: stats.penaltyGoals,
    })),
    assists: rankBy("assists").map(({ stats, ...ranked }) => ({
      ...ranked,
      assists: stats.assists,
    })),
    penalties: penaltiesOf(nights),
    ownGoals: nights
      .filter(({ stats }) => stats.ownGoals > 0)
      .map(({ player, stats }) => ({ player, ownGoals: stats.ownGoals }))
      .toSorted((one, other) => other.ownGoals - one.ownGoals),
    champions: championTeamsOf(night),
  }
}

function playedMatchesOf({ matches, stays, events }: Night): PlayedMatch[] {
  return matches.map(({ id, teamAId, teamBId }) => {
    const teams = { teamAId, teamBId }
    const ownEvents = events.get(id) ?? []
    const ownStays = stays.filter(({ matchId }) => matchId === id)
    const { a, b } = scoreOf(ownEvents, teams)
    return {
      ...{ id, ...teams, goalsA: a, goalsB: b },
      playedS: lastSecondOf(ownStays),
      ...{ stays: ownStays, events: ownEvents },
    }
  })
}

/** The end of a match takes everyone off the field at its last played second. */
function lastSecondOf(stays: readonly SessionStay[]): number {
  return Math.max(0, ...stays.map(({ leftAtS }) => leftAtS ?? 0))
}

/** An assist is ranked as a goal is, so that both have the same tiebreak. */
function rankPlayers(
  nights: readonly PlayerNight[],
  key: "goals" | "assists",
  { matches, stays }: PlayedNight
): (RankedPlayer & PlayerNight)[] {
  const goals = nights.flatMap(({ stats: { playerId, [key]: count } }) =>
    Array.from({ length: count }, () => ({
      ...{ playerId, isOwnGoal: false, isVoided: false },
    }))
  )
  const standings = rankScorers({ matches, participations: stays, goals })
  const positions = new Map(
    standings.map(({ playerId, position }) => [playerId, position])
  )
  return nights
    .flatMap(({ player, stats }) => {
      const position = positions.get(player.id)
      if (position === undefined) return []
      const { matches, wins } = stats
      return [{ player, position, matches, wins, stats }]
    })
    .toSorted((one, other) => one.position - other.position)
}

function penaltiesOf(
  nights: readonly PlayerNight[]
): DayRankingView["penalties"] {
  return nights
    .map(({ player, stats }) => ({
      player,
      taken: stats.penaltiesTaken,
      scored: stats.penaltiesScored,
      saved: stats.penaltiesSaved,
    }))
    .filter(({ taken, saved }) => taken > 0 || saved > 0)
    .toSorted(
      (one, other) =>
        other.taken - one.taken ||
        other.scored - one.scored ||
        other.saved - one.saved
    )
}

function championTeamsOf({
  championIds,
  stays,
  players,
}: Night): ChampionTeam[] {
  return championIds.map((teamId) => {
    const playerIds = new Set(
      championPlayers({ championIds: [teamId], participations: stays })
    )
    return { teamId, players: players.filter(({ id }) => playerIds.has(id)) }
  })
}
