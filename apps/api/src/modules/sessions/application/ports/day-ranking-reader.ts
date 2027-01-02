import type { ClockPause, MatchEvent, MatchStay } from "@meujogo/engines"
import type { MatchSummary } from "../../domain/match.js"
import type { SessionRef } from "../session-ref.js"

export const DAY_RANKING_READER = Symbol("DayRankingReader")

export interface SessionStay extends MatchStay {
  readonly matchId: string
}

/** What was recorded in a closed session. The pauses and the events are by the id of the match. */
export interface RecordedNight {
  readonly matches: readonly Pick<
    MatchSummary,
    "id" | "teamAId" | "teamBId" | "startedAt" | "endedAt"
  >[]
  readonly stays: readonly SessionStay[]
  readonly pauses: ReadonlyMap<string, readonly ClockPause[]>
  readonly events: ReadonlyMap<string, readonly MatchEvent[]>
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
  /**
   * The closed sessions of the group that started before this one, of any season, the last one
   * first. One without matches is not there. The events are as in `listSessionEvents`.
   */
  listPreviousNights(ref: SessionRef): Promise<RecordedNight[]>
}
