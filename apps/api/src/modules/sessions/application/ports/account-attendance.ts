import type { Session } from "../../domain/session.js"

export const ACCOUNT_ATTENDANCE = Symbol("AccountAttendance")

export interface OpenSession extends Pick<Session, "id" | "status"> {
  readonly groupId: string
}

export interface AccountAttendance {
  /**
   * The sessions that did not start and the ones in progress, as they are under the
   * lock, in every group where the account has a player.
   */
  lockOpenSessions(userId: string): Promise<OpenSession[]>
  /** Whether the account is confirmed or in the queue of one of the sessions. */
  hasPlace(userId: string, sessionIds: readonly string[]): Promise<boolean>
  /** Erases the answers of the account, and takes its players out of the teams and the goals. */
  erase(
    userId: string,
    sessionIds: readonly string[],
    leftAt: Date
  ): Promise<void>
}
