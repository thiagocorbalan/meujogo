import { applyMatchCommand } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { undoableEventIdOf, wasUndoneBy } from "../domain/match-correction.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"
import type { MatchRef } from "./ports/match-store.js"

export interface UndoRequest extends MatchRef {
  readonly userId: string
  readonly eventId: string
}

export class UndoEvent {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchEventWriter,
    private readonly updates: LiveUpdates
  ) {}

  /** An event that the account already undid stays undone, and no other goes with it. */
  async execute({ userId, eventId, ...ref }: UndoRequest): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const { match, state, now } = await this.matches.load(ref)
      const event = state.events.find(
        ({ clientEventId }) => clientEventId === eventId
      )
      if (!event) throw new NotFoundError()
      if (wasUndoneBy(userId, event)) return false

      const undoableEventId = undoableEventIdOf(match, state.events, userId)
      requireAccepted(
        applyMatchCommand(
          { ...state, undoableEventId },
          { type: "undo", targetId: eventId },
          now.getTime()
        )
      )
      await this.writer.voidEvent(ref, eventId, {
        voidedBy: userId,
        voidedAt: now,
      })
      return true
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["match"] })
  }
}
