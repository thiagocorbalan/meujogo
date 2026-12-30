import type { MatchEvent } from "@meujogo/engines"
import type { SessionRef } from "../session-ref.js"
import type { MatchRef } from "./match-store.js"

export type StoredEvent = MatchEvent & {
  /** The account, or `null` when it was deleted. */
  readonly recordedBy: string | null
}

export const MATCH_EVENT_READER = Symbol("MatchEventReader")

/** In the order they were recorded, with the voided ones. */
export interface MatchEventReader {
  listEvents(ref: MatchRef): Promise<StoredEvent[]>
  /** By the id of the match. One without events is not there. */
  listEventsByMatch(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly MatchEvent[]>>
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
