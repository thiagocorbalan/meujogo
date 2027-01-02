import type { ClockPause, MatchEvent, MatchStay } from "@meujogo/engines"
import type { MatchSummary } from "../../domain/match.js"
import type { SessionRef } from "../session-ref.js"

export const DAY_RANKING_READER = Symbol("DayRankingReader")

export interface SessionStay extends MatchStay {
  readonly matchId: string
}

/** What of a match tells who lost it. */
export interface PreviousMatch extends Pick<
  MatchSummary,
  "id" | "teamAId" | "teamBId" | "startedAt" | "endedAt"
> {
  /** In the order they were recorded. */
  readonly stays: readonly MatchStay[]
  /** With the own goals, and without the voided ones. */
  readonly goals: readonly MatchEvent[]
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
   * The matches of each closed session of the group that started before this one, of any season,
   * the last session first. One without matches is not there.
   */
  listPreviousNights(ref: SessionRef): Promise<(readonly PreviousMatch[])[]>
}
