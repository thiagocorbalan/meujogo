import type { OpenSession } from "../../domain/season-closing.js"
import type {
  NewSeason,
  Season,
  SeasonRef,
  SeasonStatus,
} from "../../domain/season.js"

export const SEASON_TURN = Symbol("SeasonTurn")

/** From one season to the next. The locks last until the transaction ends, and come in this order. */
export interface SeasonTurn {
  /** Nobody schedules a session in the group meanwhile. */
  lockGroup(groupId: string): Promise<void>
  /** `null` means that the group has no such season. */
  lockSeason(ref: SeasonRef): Promise<SeasonStatus | null>
  /** By id, as everyone who locks more than one, and as they are once locked. */
  lockOpenSessions(ref: SeasonRef): Promise<OpenSession[]>
  closeSeason(ref: SeasonRef, endsOn: string): Promise<void>
  openSeason(groupId: string, season: NewSeason): Promise<Season>
  moveSessions(
    from: SeasonRef,
    toSeasonId: string,
    sessionIds: readonly string[]
  ): Promise<void>
  /** The one that started when this one was closed. */
  findNextSeason(ref: SeasonRef): Promise<Season | null>
}
