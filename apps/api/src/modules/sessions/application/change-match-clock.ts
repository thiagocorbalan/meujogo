import { applyMatchCommand, type ClockCommand } from "@meujogo/engines"
import { MAX_REQUESTED_PAUSES } from "@meujogo/shared"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requirePausesWithinLimit } from "../domain/match.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { toPause } from "./match-clock.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchRef, MatchWriter } from "./ports/match-store.js"

/** Pauses and resumes the match. */
export class ChangeMatchClock {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchWriter,
    private readonly updates: LiveUpdates
  ) {}

  async execute(ref: MatchRef, command: ClockCommand): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const { state, now } = await this.matches.load(ref)
      const { clock } = requireAccepted(
        applyMatchCommand(state, command, now.getTime())
      )
      const changed = clock.pauses.filter(
        (pause) => !state.clock.pauses.includes(pause)
      )
      if (changed.length === 0) return false
      requirePausesWithinLimit(clock.pauses.length, MAX_REQUESTED_PAUSES)
      for (const pause of changed) {
        await this.writer.savePause(ref, toPause(pause, now.getTime()))
      }
      return true
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["match"] })
  }
}
