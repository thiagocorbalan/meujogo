import type { ClockChange, ClockRefusal, MatchClock } from "@meujogo/engines"
import { DomainError, NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  InvalidMatchRequestError,
  MatchNotRunningError,
} from "../domain/match-errors.js"
import { requirePausesWithinLimit } from "../domain/match.js"
import { toClock, toPause } from "./match-clock.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

const ERRORS: Readonly<Record<ClockRefusal, () => DomainError>> = {
  match_ended: () => new MatchNotRunningError(),
  impossible_played_second: () => new InvalidMatchRequestError("playedS"),
  impossible_pause_length: () => new InvalidMatchRequestError("pausedForS"),
  unknown_pause: () => new InvalidMatchRequestError("clientEventId"),
}

/** What pausing and resuming do alike. */
export class ChangeMatchClock {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly matches: MatchReader,
    private readonly writer: MatchWriter,
    private readonly now: () => Date
  ) {}

  execute(
    ref: MatchRef,
    change: (clock: MatchClock, now: number) => ClockChange
  ): Promise<void> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      const match = session && (await this.matches.findMatch(ref))
      if (!match) throw new NotFoundError()
      const before: MatchClock = toClock(match)
      const now = this.now().getTime()
      const outcome = change(before, now)
      if (!outcome.accepted) throw ERRORS[outcome.refusal]()
      const changed = outcome.clock.pauses.filter(
        (pause) => !before.pauses.includes(pause)
      )
      if (changed.length === 0) return
      requirePausesWithinLimit(outcome.clock.pauses.length)
      for (const pause of changed) {
        await this.writer.savePause(ref, toPause(pause, now))
      }
    })
  }
}
