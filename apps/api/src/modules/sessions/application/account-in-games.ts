import type { AccountGames } from "../../../kernel/account-games.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import { hasNotStarted } from "../domain/session-status.js"
import type { AccountAttendance } from "./ports/account-attendance.js"
import { subjectsOfPlayers } from "./tell-open-games.js"

/** Both lock every open session: one that did not start may do it while the lock is awaited. */
export class AccountInGames implements AccountGames {
  constructor(
    private readonly attendance: AccountAttendance,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async isPlaying(userId: string): Promise<boolean> {
    const open = await this.attendance.lockOpenSessions(userId)
    const inProgress = open.filter(({ status }) => !hasNotStarted(status))
    return this.attendance.hasPlace(
      userId,
      inProgress.map(({ id }) => id)
    )
  }

  async cancelAttendance(userId: string): Promise<void> {
    const open = await this.attendance.lockOpenSessions(userId)
    const notStarted = open.filter(({ status }) => hasNotStarted(status))
    if (notStarted.length > 0) {
      await this.attendance.erase(
        userId,
        notStarted.map(({ id }) => id),
        this.now()
      )
    }
    // The players lose the name and the photo in the one in progress too.
    for (const { id: sessionId, groupId, status } of open) {
      const changes = subjectsOfPlayers(status)
      this.updates.publish({ groupId, sessionId, changes })
    }
  }
}
