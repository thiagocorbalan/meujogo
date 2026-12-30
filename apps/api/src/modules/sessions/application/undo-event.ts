import { applyMatchCommand } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  requireNotVoided,
  undoableEventIdOf,
  wasVoidedBy,
} from "../domain/match-correction.js"
import type { EventRequest } from "./event-request.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"

export class UndoEvent {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchEventWriter,
    private readonly updates: LiveUpdates
  ) {}

  /** An event that the account already undid stays undone, and no other goes with it. */
  async execute({ userId, eventId, ...ref }: EventRequest): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const { match, state, now } = await this.matches.load(ref)
      const event = state.events.find(
        ({ clientEventId }) => clientEventId === eventId
      )
      if (!event) throw new NotFoundError()
      if (wasVoidedBy(userId, event)) return false
      requireNotVoided(event)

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
