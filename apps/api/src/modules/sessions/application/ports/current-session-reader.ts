import type { Session, SessionConfig } from "../../domain/session.js"

export const CURRENT_SESSION_READER = Symbol("CurrentSessionReader")

export interface CurrentSessionReader {
  /** The sessions that are still to end. */
  listOpen(groupId: string): Promise<Session[]>
  /** Of the sessions that were neither canceled nor voided. */
  findLatestStart(groupId: string): Promise<Date | null>
  /** The one that a session created now would copy. */
  readConfig(groupId: string): Promise<SessionConfig>
}
