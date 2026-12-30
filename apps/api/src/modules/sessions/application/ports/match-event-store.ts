import type { MatchEvent, ScoringEvent } from "@meujogo/engines"
import type { SessionRef } from "../session-ref.js"
import type { MatchRef } from "./match-store.js"

export type StoredEvent = MatchEvent & {
  /** The account, or `null` when it was deleted. */
  readonly recordedBy: string | null
}

export const MATCH_EVENT_READER = Symbol("MatchEventReader")

export interface MatchEventReader {
  /** In the order they were recorded, with the voided ones. */
  listEvents(ref: MatchRef): Promise<StoredEvent[]>
  /** Only what counts for the score, in no order, by the id of the match. One without goals is not there. */
  listScoringEvents(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly ScoringEvent[]>>
}

export interface EventRecord {
  readonly recordedBy: string
  readonly recordedAt: Date
}

export const MATCH_EVENT_WRITER = Symbol("MatchEventWriter")

/** Every write needs the lock of the session. */
export interface MatchEventWriter {
  /** The match keeps the one it already has with the same `clientEventId`. */
  recordEvent(
    ref: MatchRef,
    event: MatchEvent,
    record: EventRecord
  ): Promise<void>
  /** Only for a goal without one. */
  saveAssist(
    ref: MatchRef,
    goalEventId: string,
    assistPlayerId: string
  ): Promise<void>
}
