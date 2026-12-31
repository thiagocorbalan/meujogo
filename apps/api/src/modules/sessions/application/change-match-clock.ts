import { applyMatchCommand, type ClockCommand } from "@meujogo/engines"
import { MAX_REQUESTED_PAUSES } from "@meujogo/shared"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requirePausesWithinLimit } from "../domain/match.js"
import type { ClockWriter } from "./clock-writer.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchRef } from "./ports/match-store.js"

/** Pauses and resumes the match. */
export class ChangeMatchClock {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: ClockWriter,
    private readonly updates: LiveUpdates
  ) {}

  async execute(ref: MatchRef, command: ClockCommand): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const { state, now } = await this.matches.load(ref)
      const changed = requireAccepted(
        applyMatchCommand(state, command, now.getTime())
      )
      if (changed === state) return false
      requirePausesWithinLimit(
        changed.clock.pauses.length,
        MAX_REQUESTED_PAUSES
      )
      const { clock } = changed
      await this.writer.save(ref, {
        ...{ recorded: state, clock, now: now.getTime() },
      })
      return true
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["match"] })
  }
}
