import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requirePromotion } from "../domain/team-spots.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type {
  AttendanceWriter,
  PlayerInSession,
} from "./ports/attendance-writer.js"
import type { SessionLock } from "./ports/session-lock.js"
import { NO_TEAM_ON_FIELD, measureTeams } from "./session-roster.js"

export class PromoteFromQueue {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly writer: AttendanceWriter,
    private readonly now: () => Date
  ) {}

  execute({
    teamId,
    changedBy,
    ...ref
  }: PlayerInSession & {
    readonly teamId: string
    readonly changedBy: string
  }): Promise<void> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      const roster = await this.rosters.read(ref)
      const player = roster.players.find(({ id }) => id === ref.playerId)
      const team = measureTeams(roster).find(({ id }) => id === teamId)
      if (!player || !team) throw new NotFoundError()
      requirePromotion({
        sessionStatus: session.status,
        player,
        team,
        goalkeeperMode: session.config.goalkeeperMode,
        fieldPlayersPerTeam: session.config.fieldPlayersPerTeam,
        teamIdsOnField: NO_TEAM_ON_FIELD,
      })
      await this.writer.saveAnswer(ref, {
        status: "confirmed",
        queuePosition: null,
        changedBy,
      })
      await this.writer.joinTeam(ref, teamId, this.now())
    })
  }
}
