import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { teamIdsOnField } from "../domain/match.js"
import { requirePromotion } from "../domain/team-spots.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type {
  AttendanceWriter,
  PlayerInSession,
} from "./ports/attendance-writer.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import { measureTeams } from "./session-roster.js"

export class PromoteFromQueue {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly writer: AttendanceWriter,
    private readonly matches: MatchReader,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute({
    teamId,
    changedBy,
    ...ref
  }: PlayerInSession & {
    readonly teamId: string
    readonly changedBy: string
  }): Promise<void> {
    await this.transactions.run(async () => {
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
        teamIdsOnField: teamIdsOnField(await this.matches.listMatches(ref)),
      })
      await this.writer.saveAnswer(ref, {
        status: "confirmed",
        queuePosition: null,
        changedBy,
      })
      await this.writer.joinTeam(ref, teamId, this.now())
    })
    const { groupId, sessionId } = ref
    this.updates.publish({
      groupId,
      sessionId,
      changes: ["attendance", "teams"],
    })
  }
}
