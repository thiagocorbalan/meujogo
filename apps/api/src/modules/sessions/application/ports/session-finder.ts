import type { Session } from "../../domain/session.js"
import type { SessionRef } from "../session-ref.js"

export const SESSION_FINDER = Symbol("SessionFinder")

export interface SessionFinder {
  /** `null` means that the group has no such session. */
  find(ref: SessionRef): Promise<Session | null>
}
