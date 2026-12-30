import type { Session } from "../../domain/session.js"

export const SESSION_FINDER = Symbol("SessionFinder")

export interface SessionRef {
  readonly groupId: string
  readonly sessionId: string
}

export interface SessionFinder {
  /** `null` means that the group has no such session. */
  find(ref: SessionRef): Promise<Session | null>
}
