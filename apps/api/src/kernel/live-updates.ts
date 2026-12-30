export const LIVE_UPDATES = Symbol("LiveUpdates")

export type LiveSubject = "session" | "attendance" | "teams" | "match"

export interface SessionChange {
  readonly groupId: string
  readonly sessionId: string
  readonly changes: readonly LiveSubject[]
  /** Only when a single match changed. */
  readonly matchId?: string
}

export interface LiveUpdates {
  /**
   * Tells who follows the session what to read again. Call it when
   * `TransactionRunner.run` returns, and only if something changed: it goes out
   * when the outermost transaction commits, and never fails the caller.
   */
  publish(change: SessionChange): void
}
