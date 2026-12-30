import { and, asc, eq, isNull, or, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  attendance,
  player,
  sessionGoalkeeper,
  team,
  teamPlayer,
} from "../../../db/schema/index.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
  RosterTeam,
} from "../application/ports/attendance-roster.js"
import type {
  AttendanceWriter,
  PlayerInSession,
  SavedAnswer,
} from "../application/ports/attendance-writer.js"
import type { SessionRef } from "../application/session-ref.js"
import { isGoalkeeperOf } from "./session-rows.js"

export class DrizzleAttendance implements RosterReader, AttendanceWriter {
  constructor(private readonly db: Database) {}

  async read(ref: SessionRef): Promise<Roster> {
    // One at a time: inside a transaction they share a connection.
    const players = await this.readPlayers(ref)
    const teams = await this.readTeams(ref)
    return { players, teams }
  }

  async saveAnswer(
    { groupId, sessionId, playerId }: PlayerInSession,
    { status, queuePosition, changedBy }: SavedAnswer
  ): Promise<void> {
    const answer = { status, queuePosition, updatedBy: changedBy }
    await this.db
      .insert(attendance)
      .values({ groupId, sessionId, playerId, ...answer })
      .onConflictDoUpdate({
        target: [attendance.sessionId, attendance.playerId],
        set: answer,
        setWhere: eq(attendance.groupId, groupId),
      })
  }

  async eraseAnswer(ref: PlayerInSession): Promise<void> {
    const { playerId } = ref
    await this.db
      .delete(sessionGoalkeeper)
      .where(
        and(
          isGoalkeeperOf(ref),
          or(
            eq(sessionGoalkeeper.playerId, playerId),
            eq(sessionGoalkeeper.replacementPlayerId, playerId)
          )
        )
      )
    await this.db.delete(attendance).where(isIn(attendance, ref))
  }

  async joinTeam(
    { groupId, sessionId, playerId }: PlayerInSession,
    teamId: string,
    joinedAt: Date
  ): Promise<void> {
    await this.db
      .insert(teamPlayer)
      .values({ groupId, sessionId, playerId, teamId, joinedAt })
  }

  async leaveTeam(ref: PlayerInSession, leftAt: Date): Promise<void> {
    await this.db
      .update(teamPlayer)
      .set({ leftAt })
      .where(and(isIn(teamPlayer, ref), isNull(teamPlayer.leftAt)))
  }

  private readPlayers({
    groupId,
    sessionId,
  }: SessionRef): Promise<RosterPlayer[]> {
    return this.db
      .select({
        id: player.id,
        userId: player.userId,
        name: player.name,
        nickname: player.nickname,
        avatarKey: player.avatarKey,
        position: player.position,
        type: player.type,
        elo: player.elo,
        registration: player.status,
        answer: attendance.status,
        queuePosition: attendance.queuePosition,
        teamId: teamPlayer.teamId,
      })
      .from(player)
      .leftJoin(
        attendance,
        and(
          eq(attendance.groupId, player.groupId),
          eq(attendance.playerId, player.id),
          eq(attendance.sessionId, sessionId)
        )
      )
      .leftJoin(
        teamPlayer,
        and(
          eq(teamPlayer.groupId, player.groupId),
          eq(teamPlayer.playerId, player.id),
          eq(teamPlayer.sessionId, sessionId),
          isNull(teamPlayer.leftAt)
        )
      )
      .where(eq(player.groupId, groupId))
      .orderBy(asc(player.name), asc(player.id))
  }

  private readTeams({ groupId, sessionId }: SessionRef): Promise<RosterTeam[]> {
    return this.db
      .select({
        id: team.id,
        name: team.name,
        colorName: team.colorName,
        colorHex: team.colorHex,
        position: team.position,
        matchesBeforeCreation: team.matchesBeforeCreation,
      })
      .from(team)
      .where(and(eq(team.groupId, groupId), eq(team.sessionId, sessionId)))
      .orderBy(asc(team.position))
  }
}

function isIn(
  table: typeof attendance | typeof teamPlayer,
  { groupId, sessionId, playerId }: PlayerInSession
): SQL | undefined {
  return and(
    eq(table.groupId, groupId),
    eq(table.sessionId, sessionId),
    eq(table.playerId, playerId)
  )
}
