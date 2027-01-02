import {
  confirmedPlayedSeconds,
  endClock,
  remainingSeconds,
  scoreOf,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { matchDurationOf } from "../domain/match-plan.js"
import { requireTimeToFinish, statusAfterEnd } from "../domain/match.js"
import { toClock } from "./match-clock.js"
import type { MatchCloser } from "./match-closer.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

export class FinishMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly writer: MatchWriter,
    private readonly closer: MatchCloser,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  /** A match that already ended stays as it was saved, whoever asks. */
  async execute({
    role,
    userId,
    ...ref
  }: MatchRef & {
    readonly role: GroupRole
    readonly userId: string
  }): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      const match = session && (await this.matches.findMatch(ref))
      if (!match) throw new NotFoundError()
      if (match.endedAt !== null) return false

      const clock = toClock(match)
      const { endedAt } = endClock(clock, this.now().getTime())
      const durationMin = matchDurationOf(session)
      const confirmedS = confirmedPlayedSeconds(clock, endedAt)
      requireTimeToFinish(
        role,
        remainingSeconds({ durationMin, playedS: confirmedS })
      )

      const roster = await this.rosters.read(ref)
      const score = scoreOf(await this.events.listEvents(ref), match)
      const status = statusAfterEnd(match.number, roster.teams.length, score)
      await this.writer.endMatch(ref, {
        status,
        endedAt: new Date(endedAt),
        endedBy: userId,
      })
      if (status === "finished") {
        await this.closer.close(ref, { session, match, endedAt, roster })
      }
      return true
    })
    if (hasChanged) {
      this.updates.publish({ ...ref, changes: ["session", "match"] })
    }
  }
}
