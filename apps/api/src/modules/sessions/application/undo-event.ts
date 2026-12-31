import {
  applyMatchCommand,
  isLineupEvent,
  type MatchChange,
  type MatchState,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  requireNotVoided,
  undoableEventIdOf,
  wasVoidedBy,
} from "../domain/match-correction.js"
import { SessionBusyError } from "../domain/session-errors.js"
import type { SquadRecord } from "../domain/squad-record.js"
import type { EventRequest } from "./event-request.js"
import type { LineupNews } from "./lineup-news.js"
import type { LockedMatchLoader } from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import { participationChangesOf } from "./participation-changes.js"
import type {
  MatchEventReader,
  MatchEventWriter,
  StoredEvent,
} from "./ports/match-event-store.js"
import type { MatchWriter } from "./ports/match-store.js"
import type { SessionRef } from "./session-ref.js"
import type { SquadLedger } from "./squad-ledger.js"

const NOBODY_MOVED: SquadRecord = { places: [], injuredAt: null }

export class UndoEvent {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly reader: MatchEventReader,
    private readonly events: MatchEventWriter,
    private readonly writer: MatchWriter,
    private readonly ledger: SquadLedger,
    private readonly news: LineupNews
  ) {}

  /** An event that the account already undid stays undone, and no other goes with it. */
  async execute({ userId, eventId, ...ref }: EventRequest): Promise<void> {
    const undone = await this.transactions.run(async () => {
      // Which sessions to lock depends on the type, that an event never changes.
      const seen = findEvent(await this.reader.listEvents(ref), eventId)
      const { session, match, state, now, notStarted } =
        await this.matches.loadFor(seen?.type, ref)
      const event = findEvent(state.events, eventId)
      if (!event) throw new NotFoundError()
      // It was still being recorded, and to lock the other games now is out of order.
      if (!seen && event.type === "injury") throw new SessionBusyError()
      if (wasVoidedBy(userId, event)) return null
      requireNotVoided(event)

      const { groupId, sessionId } = ref
      const sessionRef = { groupId, sessionId }
      const undoableEventId = undoableEventIdOf(match, state.events, userId)
      const outcome = applyMatchCommand(
        { ...state, undoableEventId },
        { type: "undo", targetId: eventId },
        now.getTime()
      )
      const record = isLineupEvent(event)
        ? await this.reader.readSquadRecord(ref, eventId)
        : null
      const restored = await this.requireUndoable(outcome, sessionRef, record)
      await this.events.voidEvent(ref, eventId, {
        voidedBy: userId,
        voidedAt: now,
      })
      if (!isLineupEvent(event)) return NOBODY_MOVED

      await this.writer.saveParticipations(
        ref,
        participationChangesOf(state.stays, restored.stays)
      )
      if (!record) return NOBODY_MOVED
      await this.ledger.giveBack(
        { ref: sessionRef, session, notStarted },
        event,
        record,
        { changedBy: userId, at: now }
      )
      return record
    })
    if (undone) this.news.matchChanged(ref, undone)
  }

  private async requireUndoable(
    outcome: MatchChange,
    ref: SessionRef,
    record: SquadRecord | null
  ): Promise<MatchState> {
    if (record && !outcome.accepted && outcome.refusal === "place_taken") {
      // To free the place would not be enough for who was moved again.
      await this.ledger.requireUnmoved(ref, record)
    }
    return requireAccepted(outcome)
  }
}

function findEvent(
  events: readonly StoredEvent[],
  eventId: string
): StoredEvent | undefined {
  return events.find(({ clientEventId }) => clientEventId === eventId)
}
