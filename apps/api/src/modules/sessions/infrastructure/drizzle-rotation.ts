import type { LeftoverMove } from "@meujogo/engines"
import { and, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { match, rotationMove, team } from "../../../db/schema/index.js"
import type { MatchRef } from "../application/ports/match-store.js"
import type {
  QueueFormedTeam,
  RotationReader,
  RotationWriter,
} from "../application/ports/rotation-store.js"
import type { SessionRef } from "../application/session-ref.js"

export class DrizzleRotation implements RotationReader, RotationWriter {
  constructor(private readonly db: Database) {}

  listMoves({
    groupId,
    sessionId,
    matchId,
  }: MatchRef): Promise<LeftoverMove[]> {
    return this.db
      .select({
        teamId: rotationMove.teamId,
        playerInId: rotationMove.playerInId,
        playerOutId: rotationMove.playerOutId,
      })
      .from(rotationMove)
      .where(
        and(
          eq(rotationMove.groupId, groupId),
          eq(rotationMove.sessionId, sessionId),
          eq(rotationMove.matchId, matchId)
        )
      )
  }

  async saveQueueTeam(
    { groupId, sessionId, matchId }: MatchRef,
    teamId: string
  ): Promise<void> {
    await this.db
      .update(match)
      .set({ queueTeamId: teamId })
      .where(
        and(
          eq(match.groupId, groupId),
          eq(match.sessionId, sessionId),
          eq(match.id, matchId)
        )
      )
  }

  async saveMoves(
    { groupId, sessionId, matchId }: MatchRef,
    moves: readonly LeftoverMove[]
  ): Promise<void> {
    await this.db
      .insert(rotationMove)
      .values(moves.map((move) => ({ groupId, sessionId, matchId, ...move })))
  }

  async createTeam(
    { groupId, sessionId }: SessionRef,
    {
      name,
      colorName,
      colorHex,
      position,
      matchesBeforeCreation,
    }: QueueFormedTeam
  ): Promise<string> {
    const [created] = await this.db
      .insert(team)
      .values({
        groupId,
        sessionId,
        name,
        colorName,
        colorHex,
        position,
        matchesBeforeCreation,
      })
      .returning({ id: team.id })
    if (!created) throw new Error("Team was not created")
    return created.id
  }
}
