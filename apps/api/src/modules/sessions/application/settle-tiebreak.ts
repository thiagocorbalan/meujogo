import { MAX_PAUSES } from "@meujogo/shared"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import {
  canReopen,
  requireReopeningWithinLimit,
  type Match,
} from "../domain/match.js"
import {
  MatchCannotReopenError,
  MatchEndChangedError,
  NotAwaitingTiebreakError,
} from "../domain/rotation-errors.js"
import type { Session } from "../domain/session.js"
import { toPause } from "./match-clock.js"
import type { MatchCloser } from "./match-closer.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

export type TiebreakChoice = {
  /** The end that the person saw. */
  readonly endedAt: string
} & (
  | { readonly action: "advance"; readonly teamId: string }
  | { readonly action: "cancel" }
)

/** After a draw in the first match, chooses who stays or goes back to the match. */
export class SettleTiebreak {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly writer: MatchWriter,
    private readonly closer: MatchCloser,
    private readonly now: () => Date,
    private readonly newId: () => string,
    private readonly updates: LiveUpdates
  ) {}

  async execute(ref: MatchRef, choice: TiebreakChoice): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      const match = session && (await this.matches.findMatch(ref))
      if (!match) throw new NotFoundError()
      const seenEndedAt = Date.parse(choice.endedAt)
      return choice.action === "advance"
        ? this.advance(ref, { session, match }, choice.teamId, seenEndedAt)
        : this.cancel(ref, match, seenEndedAt)
    })
    if (hasChanged) {
      this.updates.publish({ ...ref, changes: ["session", "match"] })
    }
  }

  private async advance(
    ref: MatchRef,
    { session, match }: { readonly session: Session; readonly match: Match },
    teamId: string,
    seenEndedAt: number
  ): Promise<boolean> {
    if (![match.teamAId, match.teamBId].includes(teamId)) {
      throw new InvalidMatchRequestError("teamId")
    }
    if (match.status === "finished" && match.advancingTeamId === teamId) {
      return false
    }
    const endedAt = endOfDraw(match, seenEndedAt)
    await this.writer.settleMatch(ref, teamId)
    if (await this.canReopen(ref, match)) {
      const roster = await this.rosters.read(ref)
      await this.closer.close(ref, { session, match, endedAt, roster })
    }
    return true
  }

  private async cancel(
    ref: MatchRef,
    match: Match,
    seenEndedAt: number
  ): Promise<boolean> {
    if (match.status === "in_progress") return false
    const endedAt = endOfDraw(match, seenEndedAt)
    if (!(await this.canReopen(ref, match))) throw new MatchCannotReopenError()
    await this.writer.reopenMatch(ref)
    if (match.pauses.some(({ resumedAt }) => resumedAt === null)) return true

    requireReopeningWithinLimit(match.pauses.length, MAX_PAUSES)
    // What went by since the end was not played.
    const resumedAt = Math.max(endedAt, this.now().getTime())
    await this.writer.savePause(
      ref,
      toPause(
        { clientEventId: this.newId(), pausedAt: endedAt, resumedAt },
        resumedAt
      )
    )
    return true
  }

  private async canReopen(ref: MatchRef, match: Match): Promise<boolean> {
    return canReopen(match, await this.matches.listParticipations(ref))
  }
}

function endOfDraw({ status, endedAt }: Match, seenEndedAt: number): number {
  if (status !== "awaiting_tiebreak" || !endedAt) {
    throw new NotAwaitingTiebreakError()
  }
  if (endedAt.getTime() !== seenEndedAt) throw new MatchEndChangedError()
  return seenEndedAt
}
