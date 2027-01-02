import {
  rankScorers,
  rankSeason,
  type PlayedMatch,
  type PlayerStats,
  type SeasonPlace,
} from "@meujogo/engines"
import {
  competesForTitle,
  isListed,
  type RankingFilter,
  type SeasonEligibility,
} from "../domain/season-eligibility.js"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { SeasonSnapshot } from "./ports/season-snapshot-store.js"

export type SeasonNumbers = Pick<
  PlayerStats,
  | "playerId"
  | "points"
  | "matches"
  | "wins"
  | "draws"
  | "losses"
  | "goals"
  | "assists"
>

/** The numbers of who played at least one match of the season. */
export interface SeasonLine extends SeasonNumbers {
  readonly player: SeasonPlayer
}

export type SeasonStanding = SeasonPlace<SeasonLine>

export interface TopScorer {
  readonly player: SeasonPlayer
  readonly goals: number
}

export function standingsOf(
  lines: readonly SeasonLine[],
  filter: RankingFilter,
  eligibility: SeasonEligibility
): SeasonStanding[] {
  return rankSeason(
    lines.filter(({ player }) => isListed(player, filter, eligibility))
  )
}

/** Everyone in the first place among who competes, maybe nobody. */
export function championsOf(
  lines: readonly SeasonLine[],
  eligibility: SeasonEligibility
): SeasonStanding[] {
  return rankSeason(
    lines.filter(({ player }) => competesForTitle(player, eligibility))
  ).filter(isFirst)
}

/** Everyone in the first place among who competes, maybe nobody. */
export function topScorersOf(
  matches: readonly PlayedMatch[],
  lines: readonly SeasonLine[],
  eligibility: SeasonEligibility
): TopScorer[] {
  const competitors = new Map(
    lines
      .filter(({ player }) => eligibility(player).competesForTopScorer)
      .map(({ player }) => [player.id, player])
  )
  return rankScorers({
    matches,
    participations: matches.flatMap(({ id, stays }) =>
      stays.map((stay) => ({ ...stay, matchId: id }))
    ),
    goals: matches
      .flatMap(({ events }) => events)
      .filter(({ type }) => type === "goal")
      .map(({ playerId, isVoided }) => ({
        ...{ playerId, isVoided },
        isOwnGoal: false,
      }))
      .filter(({ playerId }) => competitors.has(playerId)),
  })
    .filter(isFirst)
    .flatMap(({ playerId, goals }) => {
      const player = competitors.get(playerId)
      return player ? [{ player, goals }] : []
    })
}

/** What stays of the season once it is closed. */
export function snapshotsOf(
  lines: readonly SeasonLine[],
  eligibility: SeasonEligibility
): SeasonSnapshot[] {
  const positions = new Map(
    standingsOf(lines, { includeGuests: false }, eligibility).map(
      ({ playerId, position }) => [playerId, position]
    )
  )
  const champions = new Set(
    championsOf(lines, eligibility).map(({ playerId }) => playerId)
  )
  return lines.map(({ player, ...numbers }) => ({
    ...numbers,
    position: positions.get(player.id) ?? null,
    isChampion: champions.has(player.id),
    elo: player.elo,
  }))
}

function isFirst({ position }: { readonly position: number }): boolean {
  return position === 1
}
