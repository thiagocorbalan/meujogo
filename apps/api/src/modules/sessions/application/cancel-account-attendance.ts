import type { AccountGames } from "../../../kernel/account-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { AccountAttendance } from "./ports/account-attendance.js"

export class CancelAccountAttendance implements AccountGames {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly attendance: AccountAttendance,
    private readonly now: () => Date
  ) {}

  cancelAttendance(userId: string): Promise<void> {
    return this.transactions.run(async () => {
      const sessionIds = await this.attendance.lockSessions(userId)
      if (sessionIds.length === 0) return
      await this.attendance.erase(userId, sessionIds, this.now())
    })
  }
}
