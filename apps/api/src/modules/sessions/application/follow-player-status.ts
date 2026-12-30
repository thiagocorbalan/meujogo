import type {
  PlayerGames,
  PlayerStatusChange,
} from "../../../kernel/player-games.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { AttendanceRecorder } from "./attendance-recorder.js"
import type { PlayerRegistry } from "./ports/player-registry.js"
import type { OpenSessionsLock } from "./ports/session-lock.js"

export class FollowPlayerStatus implements PlayerGames {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: OpenSessionsLock,
    private readonly registry: PlayerRegistry,
    private readonly recorder: AttendanceRecorder,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async statusChanged({
    status,
    changedBy,
    ...player
  }: PlayerStatusChange): Promise<void> {
    const changed = await this.transactions.run(async () => {
      const sessions = await this.sessions.lockNotStarted(player.groupId)
      const isFound = await this.registry.lock(player)
      if (!isFound) return []
      const at = this.now()
      if (status === "active") await this.registry.releaseInjury(player, at)
      return this.recorder.carryOver(player, sessions, status, {
        changedBy,
        at,
      })
    })
    for (const change of changed) this.updates.publish(change)
  }
}
