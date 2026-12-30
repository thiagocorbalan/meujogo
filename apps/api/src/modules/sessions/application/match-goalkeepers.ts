import type { GoalkeeperAssignment } from "@meujogo/engines"
import type { MatchTeams } from "../domain/match.js"
import type { Session } from "../domain/session.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import type { SessionRef } from "./session-ref.js"
import { currentGoalkeepers } from "./setup-goalkeepers.js"

/** What each match does to the goalkeepers that the setup chose. */
export class MatchGoalkeepers {
  constructor(
    private readonly reader: SetupReader,
    private readonly writer: SetupWriter
  ) {}

  /** Keeps only who can still be in the goal. A goal without anybody stops no match. */
  async settle(
    ref: SessionRef,
    teams: MatchTeams,
    roster: Roster,
    { status, config }: Session
  ): Promise<GoalkeeperAssignment[]> {
    const saved = await this.reader.readSetup(ref)
    const { assignments } = currentGoalkeepers(
      { firstMatch: teams, goalkeepers: saved?.goalkeepers ?? [] },
      roster,
      config
    )
    const firstMatch = status === "drawn" || !saved ? teams : saved.firstMatch
    await this.writer.saveSetup(ref, { firstMatch, goalkeepers: assignments })
    return assignments
  }

  /** Whoever has a team was in the goal for a single match. */
  async releaseImprovised(
    { groupId, sessionId }: SessionRef,
    { players }: Roster
  ): Promise<void> {
    const ref = { groupId, sessionId }
    const saved = await this.reader.readSetup(ref)
    if (!saved) return
    const inTeams = new Set(
      players.filter(({ teamId }) => teamId !== null).map(({ id }) => id)
    )
    const goalkeepers = saved.goalkeepers.filter(
      ({ playerId }) => !inTeams.has(playerId)
    )
    if (goalkeepers.length === saved.goalkeepers.length) return
    await this.writer.saveSetup(ref, { ...saved, goalkeepers })
  }
}
