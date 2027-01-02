import type { PlayedMatch } from "@meujogo/engines"
import type { SeasonPlayer } from "../../domain/season-player.js"
import type { SeasonRef } from "../../domain/season.js"

export const SEASON_HISTORY = Symbol("SeasonHistory")

export interface SeasonHistory {
  /** The finished ones, only of the closed sessions of the season. */
  listMatches(ref: SeasonRef): Promise<PlayedMatch[]>
  /** All of the group by name, with who left it. */
  listPlayers(groupId: string): Promise<SeasonPlayer[]>
}
