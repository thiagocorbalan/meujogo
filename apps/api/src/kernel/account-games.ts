export const ACCOUNT_GAMES = Symbol("AccountGames")

/** Both run in the transaction of the deletion, while the players still belong to the account. */
export interface AccountGames {
  /**
   * Whether the account is confirmed or in the queue of a session in progress, in any
   * group. Until the transaction ends, no session of those groups starts.
   */
  isPlaying(userId: string): Promise<boolean>
  /**
   * Leaves no answer of the account in the sessions that have not started.
   * That transaction limits the wait for the locks, and answers for a longer one.
   */
  cancelAttendance(userId: string): Promise<void>
}
