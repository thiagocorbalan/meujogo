import type { MatchChange, MatchEvent } from "@meujogo/engines"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireOpenToCorrect } from "../domain/match-correction.js"
import { requireEventsWithinLimit } from "../domain/match.js"
import type { CorrectedResult } from "./corrected-result.js"
import type { LockedMatch, LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"
import type { MatchRef } from "./ports/match-store.js"

export interface Correction extends MatchRef {
  readonly userId: string
  /** The event that the new one takes the place of. */
  readonly replaces?: string | undefined
}

/** What the admin changes in the events of a match, also after its end, while the session is open. */
export class MatchCorrector {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly writer: MatchEventWriter,
    private readonly result: CorrectedResult,
    private readonly updates: LiveUpdates
  ) {}

  async apply(
    correction: Correction,
    correct: (locked: LockedMatch) => MatchChange
  ): Promise<void> {
    const { groupId, sessionId, matchId } = correction
    const ref = { groupId, sessionId, matchId }
    const corrected = await this.transactions.run(async () => {
      const locked = await this.matches.load(ref)
      const change = correct(locked)
      if (change.accepted && change.state === locked.state) return null
      requireOpenToCorrect(locked.session.status)
      const { events } = requireAccepted(change)
      requireEventsWithinLimit(events.length)
      await this.write(correction, locked, events)
      await this.result.settle(ref, locked, events)
      return locked.match
    })
    if (!corrected) return
    // The score of a match that ended also decides who stays and what comes next.
    const hasEnded = corrected.endedAt !== null
    this.updates.publish({
      ...ref,
      changes: hasEnded ? ["session", "match"] : ["match"],
    })
  }

  private async write(
    { userId, replaces, ...ref }: Correction,
    { state, now }: LockedMatch,
    events: readonly MatchEvent[]
  ): Promise<void> {
    const before = new Map(
      state.events.map((event) => [event.clientEventId, event])
    )
    for (const event of events) {
      const known = before.get(event.clientEventId)
      if (!known) {
        await this.writer.recordEvent(ref, event, {
          recordedBy: userId,
          recordedAt: now,
          replaces,
        })
      } else if (event.isVoided && !known.isVoided) {
        await this.writer.voidEvent(ref, event.clientEventId, {
          voidedBy: userId,
          voidedAt: now,
        })
      }
    }
  }
}
