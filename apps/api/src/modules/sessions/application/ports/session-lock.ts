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
