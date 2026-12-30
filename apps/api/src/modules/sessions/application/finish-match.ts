import {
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
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { withoutImprovised } from "./setup-goalkeepers.js"

const NO_GOALS: Score = { teamA: 0, teamB: 0 }

export class FinishMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader & SetupWriter,
    private readonly matches: MatchReader & MatchWriter,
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
      requireTimeToFinish(role, remainingSeconds({ durationMin, playedS }))

      const roster = await this.rosters.read(ref)
      const status = statusAfterEnd(match.number, roster.teams.length, NO_GOALS)
      await this.matches.endMatch(ref, { status, endedAt: new Date(endedAt) })
      if (status === "awaiting_tiebreak") return
      await this.closePause(ref, clock, endedAt)
      await this.matches.closeParticipations(ref, playedS)
      await this.releaseImprovised(ref, roster)
    })
  }

  private async closePause(
    ref: MatchRef,
    { pauses }: MatchClock,
    resumedAt: number
  ): Promise<void> {
    const open = pauses.find((pause) => pause.resumedAt === null)
    if (open) await this.matches.savePause(ref, toPause({ ...open, resumedAt }))
  }

  /** They were in the goal for a single match. */
  private async releaseImprovised(
    { groupId, sessionId }: SessionRef,
    roster: Roster
  ): Promise<void> {
    const ref = { groupId, sessionId }
    const saved = await this.setups.readSetup(ref)
    if (!saved) return
    const goalkeepers = withoutImprovised(saved.goalkeepers, roster)
    if (goalkeepers.length === saved.goalkeepers.length) return
    await this.setups.saveSetup(ref, { ...saved, goalkeepers })
  }
}
