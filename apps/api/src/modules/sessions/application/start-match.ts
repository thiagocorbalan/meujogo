import type { GoalkeeperAssignment } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  requirePlayersInTeams,
  requireStartable,
  type MatchTeams,
} from "../domain/match.js"
import type { Session } from "../domain/session.js"
import { lineupOf } from "./match-lineup.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { measureTeams } from "./session-roster.js"
import {
  currentGoalkeepers,
  requireTeamsOfSession,
} from "./setup-goalkeepers.js"

export class StartMatch {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader & SetupWriter,
    private readonly matches: MatchReader & MatchWriter,
    private readonly now: () => Date
  ) {}

  execute({
    teamAId,
    teamBId,
    ...ref
  }: SessionRef & MatchTeams): Promise<MatchRef> {
    const teams = { teamAId, teamBId }
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      const played = await this.matches.listMatches(ref)
      requireStartable(session, played, teams)
      const roster = await this.rosters.read(ref)
      requireTeamsOfSession(teams, roster)
      requirePlayersInTeams(
        measureTeams(roster).filter(({ id }) => [teamAId, teamBId].includes(id))
      )

      const goalkeepers = await this.settleGoalkeepers(
        ref,
        teams,
        roster,
        session
      )
      if (session.status === "drawn") await this.matches.startSession(ref)
      const matchId = await this.matches.startMatch(ref, {
        ...teams,
        number: played.length + 1,
        startedAt: this.now(),
        participants: lineupOf(teams, roster, goalkeepers, session.config),
      })
      return { ...ref, matchId }
    })
  }

  /** Keeps only who can still be in the goal. A goal without anybody stops no match. */
  private async settleGoalkeepers(
    ref: SessionRef,
    teams: MatchTeams,
    roster: Roster,
    { status, config }: Session
  ): Promise<GoalkeeperAssignment[]> {
    const saved = await this.setups.readSetup(ref)
    const { assignments } = currentGoalkeepers(
      { firstMatch: teams, goalkeepers: saved?.goalkeepers ?? [] },
      roster,
      config
    )
    const firstMatch = status === "drawn" || !saved ? teams : saved.firstMatch
    await this.setups.saveSetup(ref, { firstMatch, goalkeepers: assignments })
    return assignments
  }
}
