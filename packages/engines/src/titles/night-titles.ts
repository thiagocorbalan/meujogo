import { compareIds } from "../compare-ids.ts"
import type { EloChange } from "../elo/types.ts"
import type { GoalkeeperMode } from "../goalkeepers/types.ts"
import { groupTied, type Comparison } from "../standings/shared-positions.ts"
import type { PlayerStats } from "../stats/types.ts"
import { assertUniqueIds } from "../validation.ts"
import {
  MIN_NIGHTS_UNBEATEN,
  MIN_SHARE_OF_GOALKEEPER_MATCHES,
} from "./title-rules.ts"
import type { NightTitle, TitleWinner } from "./types.ts"

type NightRecord = Pick<PlayerStats, "playerId" | "losses">

export interface NightTitlesInput {
  readonly goalkeeperMode: GoalkeeperMode
  /** Of everyone who played in the night. */
  readonly stats: readonly PlayerStats[]
  /** Everyone who played for a champion of the night. */
  readonly championPlayerIds: readonly string[]
  /** Only of who has matches that count for the ELO. */
  readonly eloChanges: readonly Pick<
    EloChange,
    "playerId" | "before" | "after"
  >[]
  /** The last one first, each with everyone who played in it. */
  readonly previousNights: readonly (readonly NightRecord[])[]
}

interface EloRise extends Pick<PlayerStats, "playerId" | "goals" | "assists"> {
  readonly gained: number
}

/** In the order they are shown, without the ones that nobody won. */
export function nightTitles(night: NightTitlesInput): NightTitle[] {
  assertNight(night)
  const titles: NightTitle[] = [
    { type: "night_champion", winners: championsOf(night) },
    { type: "top_scorer", winners: mostOf("goals", night) },
    { type: "top_assister", winners: mostOf("assists", night) },
    { type: "best_goalkeeper", winners: bestGoalkeepersOf(night) },
    { type: "unbeaten", winners: unbeatenOf(night) },
    { type: "rising_elo", winners: risingElosOf(night) },
  ]
  return titles
    .filter(({ winners }) => winners.length > 0)
    .map(({ type, winners }) => ({ type, winners: winners.toSorted(byId) }))
}

function championsOf({ championPlayerIds }: NightTitlesInput): TitleWinner[] {
  return championPlayerIds.map((playerId) => ({ playerId, value: 1 }))
}

function mostOf(
  key: "goals" | "assists",
  { stats }: NightTitlesInput
): TitleWinner[] {
  return firstOf(
    stats.filter((one) => one[key] > 0),
    (one, other) =>
      other[key] - one[key] ||
      one.matches - other.matches ||
      other.wins - one.wins
  ).map(({ playerId, [key]: value }) => ({ playerId, value }))
}

function bestGoalkeepersOf({
  goalkeeperMode,
  stats,
}: NightTitlesInput): TitleWinner[] {
  if (goalkeeperMode === "none") return []
  const most = Math.max(...stats.map((one) => one.goalkeeperMatches))
  const competitors = stats.filter(
    ({ goalkeeperMatches }) =>
      goalkeeperMatches > 0 &&
      goalkeeperMatches >= most * MIN_SHARE_OF_GOALKEEPER_MATCHES
  )
  return firstOf(
    competitors,
    (one, other) =>
      one.goalsConceded - other.goalsConceded ||
      other.penaltiesSaved - one.penaltiesSaved ||
      other.goalkeeperWins - one.goalkeeperWins
  ).map(({ playerId, goalsConceded }) => ({ playerId, value: goalsConceded }))
}

function unbeatenOf({
  stats,
  previousNights,
}: NightTitlesInput): TitleWinner[] {
  const nights = [stats, ...previousNights].map(
    (night) => new Map(night.map(({ playerId, losses }) => [playerId, losses]))
  )
  return stats
    .map(({ playerId }) => {
      const played = nights.flatMap((losses) => losses.get(playerId) ?? [])
      const lastDefeat = played.findIndex((losses) => losses > 0)
      const value = lastDefeat === -1 ? played.length : lastDefeat
      return { playerId, value }
    })
    .filter(({ value }) => value >= MIN_NIGHTS_UNBEATEN)
}

function risingElosOf({ stats, eloChanges }: NightTitlesInput): TitleWinner[] {
  const gains = new Map(
    eloChanges.map(({ playerId, before, after }) => [playerId, after - before])
  )
  const rises = stats
    .map(({ playerId, goals, assists }): EloRise => ({
      ...{ playerId, goals, assists },
      gained: gains.get(playerId) ?? 0,
    }))
    .filter(({ gained }) => gained > 0)
  return firstOf(
    rises,
    (one, other) =>
      other.gained - one.gained ||
      other.goals - one.goals ||
      other.assists - one.assists
  ).map(({ playerId, gained }) => ({ playerId, value: gained }))
}

/** Everyone who ties in the first place, maybe nobody. */
function firstOf<T>(
  competitors: readonly T[],
  compare: Comparison<T>
): readonly T[] {
  return groupTied(competitors, compare).at(0) ?? []
}

function byId(one: TitleWinner, other: TitleWinner): number {
  return compareIds(one.playerId, other.playerId)
}

function idOf({ playerId }: NightRecord) {
  return { id: playerId }
}

function assertNight({
  stats,
  championPlayerIds,
  eloChanges,
  previousNights,
}: NightTitlesInput): void {
  assertUniqueIds("stats", stats.map(idOf))
  for (const night of previousNights) {
    assertUniqueIds("previousNights", night.map(idOf))
  }
  const played = new Set(stats.map(({ playerId }) => playerId))
  const named = eloChanges.map(({ playerId }) => playerId)
  for (const playerId of [...championPlayerIds, ...named]) {
    if (!played.has(playerId)) {
      throw new RangeError(`${playerId} did not play in the night`)
    }
  }
}
