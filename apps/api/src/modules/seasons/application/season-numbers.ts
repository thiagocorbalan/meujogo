import { playerStats, type PlayedMatch } from "@meujogo/engines"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { SeasonRef } from "../domain/season.js"
import type { SeasonHistory } from "./ports/season-history.js"
import type { SeasonLine, SeasonNumbers } from "./season-line.js"

export interface PlayedSeason {
  readonly matches: readonly PlayedMatch[]
  /** By the id of the player. */
  readonly lines: readonly SeasonLine[]
}

/**
 * Works out the numbers of a season from what was played.
 * Needs the locks of the closing or a snapshot, so that nothing changes between two reads.
 */
export class SeasonNumbersReader {
  constructor(private readonly history: SeasonHistory) {}

  async read(ref: SeasonRef): Promise<PlayedSeason> {
    const matches = await this.history.listMatches(ref)
    const players = await this.history.listPlayers(ref.groupId)
    const numbers = playerStats({ matches }).map(
      ({
        playerId,
        points,
        wins,
        draws,
        losses,
        goals,
        assists,
        ...stats
      }) => ({
        ...{ playerId, points, wins, draws, losses, goals, assists },
        matches: stats.matches,
      })
    )
    return { matches, lines: withPlayers(numbers, players) }
  }
}

export function withPlayers<Numbers extends SeasonNumbers>(
  numbers: readonly Numbers[],
  players: readonly SeasonPlayer[]
): (Numbers & { readonly player: SeasonPlayer })[] {
  const byId = new Map(players.map((player) => [player.id, player]))
  return numbers.map((line) => {
    const player = byId.get(line.playerId)
    if (!player) throw new Error("Player outside the group of the season")
    return { ...line, player }
  })
}
