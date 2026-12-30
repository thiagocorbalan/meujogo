import type { AccountGames } from "../../../kernel/account-games.js"
import { hasNotStarted } from "../domain/session-status.js"
import type { AccountAttendance } from "./ports/account-attendance.js"

export class AccountInGames implements AccountGames {
  constructor(
    private readonly attendance: AccountAttendance,
    private readonly now: () => Date
  ) {}

  async isPlaying(userId: string): Promise<boolean> {
    const running = await this.lock(userId, { started: true })
    return this.attendance.hasPlace(userId, running)
  }

  async cancelAttendance(userId: string): Promise<void> {
    const sessionIds = await this.lock(userId, { started: false })
    if (sessionIds.length === 0) return
    await this.attendance.erase(userId, sessionIds, this.now())
  }

  /** Always locks them all: one that did not start may do it while the lock is awaited. */
  private async lock(
    userId: string,
    { started }: { readonly started: boolean }
  ): Promise<string[]> {
    const open = await this.attendance.lockOpenSessions(userId)
    return open
      .filter(({ status }) => hasNotStarted(status) !== started)
      .map(({ id }) => id)
  }
}
