import { applyMatchCommand, findUnvoidedEvent } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireAssistAuthor, requireOpenToAssist } from "../domain/match.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"
import type { MatchRef } from "./ports/match-store.js"

export interface AssistRequest extends MatchRef {
  readonly goalEventId: string
  readonly assistPlayerId: string
}

export interface AssistAuthor {
  readonly userId: string
  readonly role: GroupRole
}

/** Completes the assist that a goal does not have yet. */
export class SetAssist {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchEventWriter,
    private readonly updates: LiveUpdates
  ) {}

  async execute(
    { goalEventId, assistPlayerId, ...ref }: AssistRequest,
    author: AssistAuthor
  ): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const { session, state, now } = await this.matches.load(ref)
      const goal = findUnvoidedEvent(state.events, goalEventId)
      if (!goal) throw new NotFoundError()
      requireAssistAuthor(author, goal.recordedBy)

      const change = applyMatchCommand(
        state,
        { type: "assist", goalEventId, assistPlayerId },
        now.getTime()
      )
      if (change.accepted && change.state === state) return false
      requireOpenToAssist(author.role, session.status, state.clock.endedAt)
      const { events } = requireAccepted(change)
      await this.writer.saveAssist(ref, goalEventId, assistPlayerId)
      const minuteS = findUnvoidedEvent(events, goalEventId)?.minuteS ?? null
      if (minuteS !== null && minuteS !== goal.minuteS) {
        await this.writer.correctMinutes(ref, [
          { clientEventId: goalEventId, minuteS },
        ])
      }
      return true
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["match"] })
  }
}
