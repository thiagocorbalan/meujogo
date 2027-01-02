import type { OpenSession } from "../../domain/season-closing.js"
import type { Season, SeasonRef } from "../../domain/season.js"

export const SEASON_READER = Symbol("SeasonReader")

export interface SeasonReader {
  /** The open one first, and then from the newest to the oldest. */
  listSeasons(groupId: string): Promise<Season[]>
  /** `null` means that the group has no such season. */
  findSeason(ref: SeasonRef): Promise<Season | null>
  listOpenSessions(ref: SeasonRef): Promise<OpenSession[]>
}
