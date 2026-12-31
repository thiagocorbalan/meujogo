import type { MatchEvent, ScoringEvent } from "@meujogo/engines"
import type { EventHistory } from "../../domain/match-correction.js"
import type { SquadRecord } from "../../domain/squad-record.js"
import type { SessionRef } from "../session-ref.js"
import type { MatchRef } from "./match-store.js"

export type StoredEvent = MatchEvent & EventHistory

export const MATCH_EVENT_READER = Symbol("MatchEventReader")

export interface MatchEventReader {
  /** In the order they were recorded, with the voided ones. */
  listEvents(ref: MatchRef): Promise<StoredEvent[]>
  /** Only what counts for the score, in no order, by the id of the match. One without goals is not there. */
  listScoringEvents(
    ref: SessionRef
  ): Promise<ReadonlyMap<string, readonly ScoringEvent[]>>
  /** In any match of the session, also voided. */
  hasEvent(ref: SessionRef, eventId: string): Promise<boolean>
  /** `null` when the event changed nothing outside the field. */
  readSquadRecord(ref: MatchRef, eventId: string): Promise<SquadRecord | null>
}

export interface EventRecord {
  readonly recordedBy: string
  readonly recordedAt: Date
  /** The event that it takes the place of, when it is a correction. */
  readonly replaces?: string | undefined
  readonly squad?: SquadRecord | undefined
}

export interface EventVoid {
  readonly voidedBy: string
  readonly voidedAt: Date
}

export interface EventMinute {
  readonly clientEventId: string
  readonly minuteS: number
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
  /** Keeps who voided it first. */
  voidEvent(ref: MatchRef, eventId: string, record: EventVoid): Promise<void>
  /** By the clock, also of the voided ones. It is not a correction of who runs the match. */
  correctMinutes(ref: MatchRef, minutes: readonly EventMinute[]): Promise<void>
  /** Only for a goal without one. */
  saveAssist(
    ref: MatchRef,
    goalEventId: string,
    assistPlayerId: string
  ): Promise<void>
}
