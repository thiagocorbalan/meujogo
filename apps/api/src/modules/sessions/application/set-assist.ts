import { applyMatchCommand } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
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
    private readonly writer: MatchEventWriter
  ) {}

  execute(
    { goalEventId, assistPlayerId, ...ref }: AssistRequest,
    author: AssistAuthor
  ): Promise<void> {
    return this.transactions.run(async () => {
      const { session, state, now } = await this.matches.load(ref)
      const goal = state.events.find(
        ({ clientEventId, isVoided }) =>
          clientEventId === goalEventId && !isVoided
      )
      if (!goal) throw new NotFoundError()
      requireAssistAuthor(author, goal.recordedBy)

      const change = applyMatchCommand(
        state,
        { type: "assist", goalEventId, assistPlayerId },
        now.getTime()
      )
      if (change.accepted && change.state === state) return
      requireOpenToAssist(author.role, session.status, state.clock.endedAt)
      requireAccepted(change)
      await this.writer.saveAssist(ref, goalEventId, assistPlayerId)
    })
  }
}
