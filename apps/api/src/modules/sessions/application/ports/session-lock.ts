import type { Session } from "../../domain/session.js"
import type { SessionRef } from "../session-ref.js"

export const SESSION_LOCK = Symbol("SessionLock")

export interface SessionLock {
  /**
   * The first step of every write in a session, which nobody else changes until the transaction ends.
   * `null` means that the group has no such session.
   */
  lock(ref: SessionRef): Promise<Session | null>
}

export const OPEN_SESSIONS_LOCK = Symbol("OpenSessionsLock")

/** For what reaches more than one session of the group: everyone locks them in the same order. */
export interface OpenSessionsLock {
  lockNotStarted(groupId: string): Promise<Session[]>
  /** With the one in progress. */
  lockOpen(groupId: string): Promise<Session[]>
  /** The one asked for, whatever its status, comes only when the group has it. */
  lockWithNotStarted(ref: SessionRef): Promise<Session[]>
}
