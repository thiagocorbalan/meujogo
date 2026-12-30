export const ACCOUNT_GAMES = Symbol("AccountGames")

export interface AccountGames {
  /**
   * Leaves no answer of the account in the sessions that have not started.
   * Call it in the transaction of the deletion, while the players still belong to the account.
   * That transaction limits the wait for the locks, and answers for a longer one.
   */
  cancelAttendance(userId: string): Promise<void>
}
