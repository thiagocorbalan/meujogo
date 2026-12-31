import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import {
  requirePlayersInTeams,
  requireStartable,
  type MatchTeams,
} from "../domain/match.js"
import { requireRotationDone } from "../domain/next-match.js"
import type { BetweenMatchesReader } from "./between-matches.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import { lineupOf } from "./match-lineup.js"
import type { MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"
import { measureTeams } from "./session-roster.js"
import { teamOutsideSession } from "./setup-goalkeepers.js"

export class StartMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly between: BetweenMatchesReader,
    private readonly goalkeepers: MatchGoalkeepers,
    private readonly writer: MatchWriter,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute({
    teamAId,
    teamBId,
    ...ref
  }: SessionRef & MatchTeams): Promise<MatchRef> {
    const teams = { teamAId, teamBId }
    const started = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      const {
        matches: played,
        roster,
        step,
      } = await this.between.read(ref, session)
      requireStartable(session, played, teams)
      requireRotationDone(step)
      const goneTeam = teamOutsideSession(teams, roster)
      if (goneTeam) throw new InvalidMatchRequestError(goneTeam)
      requirePlayersInTeams(
        measureTeams(roster).filter(({ id }) => [teamAId, teamBId].includes(id))
      )

      const goalkeepers = await this.goalkeepers.settle(
        ref,
        teams,
        roster,
        session
      )
      if (session.status === "drawn") await this.writer.startSession(ref)
      const matchId = await this.writer.startMatch(ref, {
        ...teams,
        number: played.length + 1,
        startedAt: this.now(),
        participants: lineupOf(teams, roster, goalkeepers, session.config),
      })
      return { ...ref, matchId }
    })
    this.updates.publish({ ...started, changes: ["session", "match"] })
    return started
  }
}
