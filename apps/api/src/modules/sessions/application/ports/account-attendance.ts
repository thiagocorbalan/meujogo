export const ACCOUNT_ATTENDANCE = Symbol("AccountAttendance")

export interface AccountAttendance {
  /** The sessions that have not started, in every group where the account has a player. */
  lockSessions(userId: string): Promise<string[]>
  /** Erases the answers of the account, and takes its players out of the teams and the goals. */
  erase(
    userId: string,
    sessionIds: readonly string[],
    leftAt: Date
  ): Promise<void>
}
