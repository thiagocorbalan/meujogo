import type { ClockPause, MatchEvent, MatchStay } from "@meujogo/engines"
import type { SessionRef } from "../session-ref.js"

export const DAY_RANKING_READER = Symbol("DayRankingReader")

export interface SessionStay extends MatchStay {
  readonly matchId: string
}

/** Of every match of the session. */
export interface DayRankingReader {
  /** In the order they were recorded. */
  listSessionStays(ref: SessionRef): Promise<SessionStay[]>
  /** By the id of the match. One without any is not there. */
  listSessionPauses(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly ClockPause[]>>
  /**
   * The goals and the missed penalties that were not voided, in the order they were recorded
   * and by the id of the match. One without any is not there.
   */
  listSessionEvents(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly MatchEvent[]>>
}
