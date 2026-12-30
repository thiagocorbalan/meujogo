import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireNewTeam } from "../domain/new-team.js"
import type { TeamColor } from "../domain/team-colors.js"
import {
  enteringQueueOf,
  type BetweenMatchesReader,
} from "./between-matches.js"
import type { RotationWriter } from "./ports/rotation-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"
import type { TeamMoves } from "./team-moves.js"
import { isFormedAs, labelNewTeam } from "./team-vests.js"

export interface NewTeamRequest {
  readonly vest: TeamColor
  readonly position: number
  readonly changedBy: string
}

/** The first ones of the queue become a team, which waits for its turn. */
export class FormTeam {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly between: BetweenMatchesReader,
    private readonly writer: RotationWriter,
    private readonly teamMoves: TeamMoves,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute(
    ref: SessionRef,
    { vest, position, changedBy }: NewTeamRequest
  ): Promise<void> {
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      const { roster, matches, finished } = await this.between.read(
        ref,
        session
      )
      const { teams } = roster
      const formed = teams.find((team) => team.position === position)
      if (formed && isFormedAs(formed, vest)) return false

      const queue = enteringQueueOf(roster, session)
      requireNewTeam(
        {
          session,
          matchCount: matches.length,
          teamCount: teams.length,
          queuedPlayers: queue.length,
        },
        position
      )
      const teamId = await this.writer.createTeam(ref, {
        ...labelNewTeam(teams, vest),
        position,
        matchesBeforeCreation: finished.length,
      })
      const { fieldPlayersPerTeam } = session.config
      await this.teamMoves.enter(
        ref,
        teamId,
        queue.slice(0, fieldPlayersPerTeam).map(({ id }) => id),
        { changedBy, at: this.now() }
      )
      return true
    })
    if (hasChanged) {
      this.updates.publish({ ...ref, changes: ["attendance", "teams"] })
    }
  }
}
