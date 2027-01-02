import type { MatchEvent, MatchStay } from "@meujogo/engines"
import type { SessionRef } from "../session-ref.js"

export const DAY_RANKING_READER = Symbol("DayRankingReader")

export interface SessionStay extends MatchStay {
  readonly matchId: string
}

/** Both in the order they were recorded, of every match of the session. */
export interface DayRankingReader {
  listSessionStays(ref: SessionRef): Promise<SessionStay[]>
  /**
   * The goals and the missed penalties that were not voided, by the id of the match. One
   * without any is not there.
   */
  listSessionEvents(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly MatchEvent[]>>
}
