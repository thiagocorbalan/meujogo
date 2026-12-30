import type { AccountGames } from "../../../kernel/account-games.js"
import type { AccountAttendance } from "./ports/account-attendance.js"

export class CancelAccountAttendance implements AccountGames {
  constructor(
    private readonly attendance: AccountAttendance,
    private readonly now: () => Date
  ) {}

  async cancelAttendance(userId: string): Promise<void> {
    const sessionIds = await this.attendance.lockSessions(userId)
    if (sessionIds.length === 0) return
    await this.attendance.erase(userId, sessionIds, this.now())
  }
}
