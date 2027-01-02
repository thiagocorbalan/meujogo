import {
  rankScorers,
  rankSeason,
  type PlayedMatch,
  type PlayerStats,
  type SeasonPlace,
} from "@meujogo/engines"
import {
  WITHOUT_GUESTS,
  isListed,
  type RankingFilter,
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
  filter: RankingFilter
): SeasonStanding[] {
  return rankSeason(lines.filter(({ player }) => isListed(player, filter)))
}

/** Everyone in the first place among who competes, maybe nobody. */
export function championsOf(lines: readonly SeasonLine[]): SeasonStanding[] {
  return standingsOf(lines, WITHOUT_GUESTS).filter(isFirst)
}

/** Everyone in the first place among who competes, maybe nobody. */
export function topScorersOf(
  matches: readonly PlayedMatch[],
  lines: readonly SeasonLine[]
): TopScorer[] {
  const competitors = new Map(
    lines
      .filter(({ player }) => isListed(player, WITHOUT_GUESTS))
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
export function snapshotsOf(lines: readonly SeasonLine[]): SeasonSnapshot[] {
  const positions = positionsIn(lines, WITHOUT_GUESTS)
  const positionsWithGuests = positionsIn(lines, { includeGuests: true })
  return lines.map(({ player, ...numbers }) => {
    const position = positions.get(player.id) ?? null
    return {
      ...numbers,
      position,
      positionWithGuests: positionsWithGuests.get(player.id) ?? null,
      isChampion: position === 1,
      elo: player.elo,
    }
  })
}

function positionsIn(
  lines: readonly SeasonLine[],
  filter: RankingFilter
): ReadonlyMap<string, number> {
  return new Map(
    standingsOf(lines, filter).map(({ playerId, position }) => [
      playerId,
      position,
    ])
  )
}

function isFirst({ position }: { readonly position: number }): boolean {
  return position === 1
}
