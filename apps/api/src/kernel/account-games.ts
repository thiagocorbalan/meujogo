export const ACCOUNT_GAMES = Symbol("AccountGames")

export interface AccountGames {
  /**
   * Leaves no answer of the account in the sessions that have not started.
   * Call it in the transaction of the deletion, while the players still belong to the account.
   */
  cancelAttendance(userId: string): Promise<void>
}
