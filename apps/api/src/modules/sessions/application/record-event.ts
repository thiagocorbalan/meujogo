import {
  applyMatchCommand,
  findUnvoidedEvent,
  type RecordEvent as RecordEventCommand,
} from "@meujogo/engines"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireEventsWithinLimit } from "../domain/match.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"
import type { MatchRef } from "./ports/match-store.js"

export class RecordEvent {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchEventWriter
  ) {}

  /** An event that the match already has stays as it was. */
  execute(
    { userId, ...ref }: MatchRef & { readonly userId: string },
    command: RecordEventCommand
  ): Promise<void> {
    return this.transactions.run(async () => {
      const { state, now } = await this.matches.load(ref)
      const changed = requireAccepted(
        applyMatchCommand(state, command, now.getTime())
      )
      if (changed === state) return
      requireEventsWithinLimit(changed.events.length)
      const recorded = findUnvoidedEvent(changed.events, command.clientEventId)
      if (!recorded) throw new Error("Accepted event was not recorded")
      await this.writer.recordEvent(ref, recorded, {
        recordedBy: userId,
        recordedAt: now,
      })
    })
  }
}
