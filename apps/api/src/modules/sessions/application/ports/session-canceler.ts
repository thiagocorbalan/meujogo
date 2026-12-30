import type { SessionRef } from "../session-ref.js"

export const SESSION_CANCELER = Symbol("SessionCanceler")

export interface SessionCanceler {
  cancel(ref: SessionRef, canceledAt: Date): Promise<void>
}
