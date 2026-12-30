import {
  confirmedPlayedSeconds,
  playedSeconds,
  remainingSeconds,
  scoreOf,
  type MatchClock,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireTimeToFinish, statusAfterEnd } from "../domain/match.js"
import { endOf, toClock, toPause } from "./match-clock.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

export class FinishMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly goalkeepers: MatchGoalkeepers,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly writer: MatchWriter,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  /** A match that already ended stays as it was saved, whoever asks. */
  async execute({
    role,
    ...ref
  }: MatchRef & { readonly role: GroupRole }): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      const match = session && (await this.matches.findMatch(ref))
      if (!match) throw new NotFoundError()
      if (match.endedAt !== null) return false

      const clock = toClock(match)
      const endedAt = endOf(clock, this.now().getTime())
      const playedS = playedSeconds(clock, endedAt)
      const { matchDurationMin: durationMin } = session.config
      const confirmedS = confirmedPlayedSeconds(clock, endedAt)
      requireTimeToFinish(
        role,
        remainingSeconds({ durationMin, playedS: confirmedS })
      )

      const roster = await this.rosters.read(ref)
      const score = scoreOf(await this.events.listEvents(ref), match)
      const status = statusAfterEnd(match.number, roster.teams.length, score)
      await this.writer.endMatch(ref, { status, endedAt: new Date(endedAt) })
      if (status === "awaiting_tiebreak") return true
      await this.closePause(ref, clock, endedAt)
      await this.writer.closeParticipations(ref, playedS)
      await this.goalkeepers.releaseImprovised(ref, roster)
      return true
    })
    if (hasChanged) {
      this.updates.publish({ ...ref, changes: ["session", "match"] })
    }
  }

  private async closePause(
    ref: MatchRef,
    { pauses }: MatchClock,
    resumedAt: number
  ): Promise<void> {
    const open = pauses.find((pause) => pause.resumedAt === null)
    if (!open) return
    const closed = toPause({ ...open, resumedAt }, resumedAt)
    await this.writer.savePause(ref, closed)
  }
}
