import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import { requireLastMatch } from "../domain/next-match.js"
import {
  QueueTeamChangedError,
  RotationAlreadyAppliedError,
} from "../domain/rotation-errors.js"
import { InvalidTransitionError } from "../domain/session-errors.js"
import type { BetweenMatchesReader } from "./between-matches.js"
import type { MatchRef } from "./ports/match-store.js"
import type { RotationWriter } from "./ports/rotation-store.js"
import type { SessionLock } from "./ports/session-lock.js"

export interface QueueTeamChoice {
  readonly teamId: string
  /** The one that the person saw as chosen. */
  readonly currentTeamId: string | null
}

/** After a draw with two teams, chooses the one that receives the queue. */
export class ChooseQueueTeam {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly between: BetweenMatchesReader,
    private readonly writer: RotationWriter,
    private readonly updates: LiveUpdates
  ) {}

  async execute(
    ref: MatchRef,
    { teamId, currentTeamId }: QueueTeamChoice
  ): Promise<void> {
    const { groupId, sessionId, matchId } = ref
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      const { matches, moves, canChooseQueueTeam } = await this.between.read(
        { groupId, sessionId },
        session
      )
      const match = matches.find(({ id }) => id === matchId)
      if (!match) throw new NotFoundError()
      if (![match.teamAId, match.teamBId].includes(teamId)) {
        throw new InvalidMatchRequestError("teamId")
      }
      if (match.queueTeamId === teamId) return false
      requireLastMatch(matches, matchId)
      if (moves.length > 0) throw new RotationAlreadyAppliedError()
      if (!canChooseQueueTeam) throw new InvalidTransitionError()
      if (match.queueTeamId !== currentTeamId) throw new QueueTeamChangedError()
      await this.writer.saveQueueTeam(ref, teamId)
      return true
    })
    if (hasChanged) {
      this.updates.publish({ groupId, sessionId, changes: ["session"] })
    }
  }
}
