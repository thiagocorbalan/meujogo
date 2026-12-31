import type { EloChange, TeamStanding } from "@meujogo/engines"
import type { SavedResult } from "../session-result.js"
import type { SessionRef } from "../session-ref.js"

export const SESSION_RESULT_READER = Symbol("SessionResultReader")

export interface SessionResultReader {
  /** `null` while the session is not closed. */
  findResult(ref: SessionRef): Promise<SavedResult | null>
}

export const SESSION_RESULT_WRITER = Symbol("SessionResultWriter")

/** Every write needs the lock of the session and of who played. */
export interface SessionResultWriter {
  saveStandings(
    ref: SessionRef,
    standings: readonly TeamStanding[]
  ): Promise<void>
  /** Refuses a second change of the same player in the session. */
  saveElo(ref: SessionRef, changes: readonly EloChange[]): Promise<void>
  /** Gives each player of the group the ELO that the session saved. */
  applyElo(ref: SessionRef): Promise<void>
  closeSession(ref: SessionRef, closedAt: Date): Promise<void>
}
