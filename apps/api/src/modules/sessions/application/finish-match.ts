import {
  confirmedPlayedSeconds,
  playedSeconds,
  remainingSeconds,
  type MatchClock,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  requireTimeToFinish,
  statusAfterEnd,
  type Score,
} from "../domain/match.js"
import { endOf, toClock, toPause } from "./match-clock.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

const NO_GOALS: Score = { teamA: 0, teamB: 0 }

export class FinishMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly goalkeepers: MatchGoalkeepers,
    private readonly matches: MatchReader,
    private readonly writer: MatchWriter,
    private readonly now: () => Date
  ) {}

  /** A match that already ended stays as it was saved, whoever asks. */
  execute({
    role,
    ...ref
  }: MatchRef & { readonly role: GroupRole }): Promise<void> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      const match = session && (await this.matches.findMatch(ref))
      if (!match) throw new NotFoundError()
      if (match.endedAt !== null) return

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
      const status = statusAfterEnd(match.number, roster.teams.length, NO_GOALS)
      await this.writer.endMatch(ref, { status, endedAt: new Date(endedAt) })
      if (status === "awaiting_tiebreak") return
      await this.closePause(ref, clock, endedAt)
      await this.writer.closeParticipations(ref, playedS)
      await this.goalkeepers.releaseImprovised(ref, roster)
    })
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
