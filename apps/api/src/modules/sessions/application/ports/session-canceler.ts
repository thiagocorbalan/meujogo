import type { SessionRef } from "./session-finder.js"

export const SESSION_CANCELER = Symbol("SessionCanceler")

export interface SessionCanceler {
  cancel(ref: SessionRef, canceledAt: Date): Promise<void>
}
