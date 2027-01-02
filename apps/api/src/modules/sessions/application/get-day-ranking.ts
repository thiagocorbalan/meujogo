import {
  championPlayers,
  nightTitles,
  playedSeconds,
  playerStats,
  rankScorers,
  scoreOf,
  type NightTitle,
  type PlayedMatch,
  type PlayerStats,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import { requireClosed } from "../domain/closing.js"
import type { SessionConfig } from "../domain/session.js"
import type { RosterPlayer, RosterReader } from "./ports/attendance-roster.js"
import type { ChampionPhotoReader } from "./ports/champion-photo-store.js"
import type {
  DayRankingReader,
  RecordedNight,
  SessionStay,
} from "./ports/day-ranking-reader.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionResultReader } from "./ports/session-result-store.js"
import type { SessionRef } from "./session-ref.js"
import { championIdsOf, type SavedResult } from "./session-result.js"

interface RankedPlayer extends Pick<PlayerStats, "matches" | "wins"> {
  readonly player: RosterPlayer
  /** Tied players share it. */
  readonly position: number
}

interface ChampionTeam {
  readonly teamId: string
  readonly players: readonly RosterPlayer[]
}

interface DayTitle extends Pick<NightTitle, "type"> {
  /** By name. */
  readonly winners: readonly {
    readonly player: RosterPlayer
    readonly value: number
  }[]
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
  readonly titles: readonly DayTitle[]
  readonly championPhotoKey: string | null
}

interface Night extends RecordedNight {
  readonly goalkeeperMode: SessionConfig["goalkeeperMode"]
  readonly championIds: readonly string[]
  readonly eloChanges: SavedResult["elo"]
  readonly championPhotoKey: string | null
  /** The last one first. */
  readonly previousNights: readonly RecordedNight[]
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

/** What each player did in a closed session. The champions and the ELO are the saved ones. */
export class GetDayRanking {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly results: SessionResultReader,
    private readonly matches: Pick<MatchReader, "listMatches">,
    private readonly ranking: DayRankingReader,
    private readonly rosters: RosterReader,
    private readonly photos: ChampionPhotoReader
  ) {}

  async execute(ref: SessionRef): Promise<DayRankingView> {
    return describeNight(await this.snapshot.inSnapshot(() => this.read(ref)))
  }

  private async read(ref: SessionRef): Promise<Night> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    requireClosed(session)
    const saved = await this.results.findResult(ref)
    if (!saved) throw new Error("Closed session without a result")
    return {
      goalkeeperMode: session.config.goalkeeperMode,
      championIds: championIdsOf(saved.standings),
      eloChanges: saved.elo,
      championPhotoKey: await this.photos.findPhotoKey(ref),
      matches: await this.matches.listMatches(ref),
      stays: await this.ranking.listSessionStays(ref),
      pauses: await this.ranking.listSessionPauses(ref),
      events: await this.ranking.listSessionEvents(ref),
      previousNights: await this.ranking.listPreviousNights(ref),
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
    titles: titlesOf(night, [...stats.values()]),
    championPhotoKey: night.championPhotoKey,
  }
}

function playedMatchesOf({
  matches,
  stays,
  pauses,
  events,
}: RecordedNight): PlayedMatch[] {
  return matches.map(({ id, teamAId, teamBId, startedAt, endedAt }) => {
    if (!endedAt) throw new Error("Closed session with a match without an end")
    const teams = { teamAId, teamBId }
    const ownEvents = events.get(id) ?? []
    const ownStays = stays.filter(({ matchId }) => matchId === id)
    const { a, b } = scoreOf(ownEvents, teams)
    const clock = {
      startedAt: startedAt.getTime(),
      endedAt: endedAt.getTime(),
      pauses: pauses.get(id) ?? [],
    }
    return {
      ...{ id, ...teams, goalsA: a, goalsB: b },
      playedS: playedSeconds(clock, clock.endedAt),
      ...{ stays: ownStays, events: ownEvents },
    }
  })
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

function titlesOf(
  { previousNights, players, ...night }: Night,
  stats: readonly PlayerStats[]
): DayTitle[] {
  return nightTitles({
    ...{ goalkeeperMode: night.goalkeeperMode, stats },
    eloChanges: night.eloChanges,
    championPlayerIds: championPlayers({
      ...{ championIds: night.championIds, participations: night.stays },
    }),
    previousNights: previousNights.map((previous) =>
      playerStats({ matches: playedMatchesOf(previous) })
    ),
  }).map(({ type, winners }) => {
    const values = new Map(
      winners.map(({ playerId, value }) => [playerId, value])
    )
    return {
      type,
      winners: players.flatMap((player) => {
        const value = values.get(player.id)
        return value === undefined ? [] : [{ player, value }]
      }),
    }
  })
}
