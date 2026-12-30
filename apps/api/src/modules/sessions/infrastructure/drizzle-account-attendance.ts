import { and, asc, eq, inArray, isNull, or } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  attendance,
  gameSession,
  player,
  sessionGoalkeeper,
  teamPlayer,
} from "../../../db/schema/index.js"
import type { AccountAttendance } from "../application/ports/account-attendance.js"
import { NOT_STARTED_STATUSES } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"

/** Crosses the groups of the account, and touches only the players that are its own. */
export class DrizzleAccountAttendance implements AccountAttendance {
  constructor(private readonly db: Database) {}

  async lockOpenSessions(
    userId: string
  ): Promise<Pick<Session, "id" | "status">[]> {
    const groupIds = this.db
      .select({ id: player.groupId })
      .from(player)
      .where(eq(player.userId, userId))
    return this.db
      .select({ id: gameSession.id, status: gameSession.status })
      .from(gameSession)
      .where(
        and(
          inArray(gameSession.groupId, groupIds),
          inArray(gameSession.status, [...NOT_STARTED_STATUSES, "in_progress"])
        )
      )
      .orderBy(asc(gameSession.id))
      .for("no key update")
  }

  async hasPlace(
    userId: string,
    sessionIds: readonly string[]
  ): Promise<boolean> {
    if (sessionIds.length === 0) return false
    const [found] = await this.db
      .select({ id: attendance.id })
      .from(attendance)
      .innerJoin(
        player,
        and(
          eq(player.groupId, attendance.groupId),
          eq(player.id, attendance.playerId)
        )
      )
      .where(
        and(
          eq(player.userId, userId),
          inArray(attendance.sessionId, [...sessionIds]),
          inArray(attendance.status, ["confirmed", "queued"])
        )
      )
      .limit(1)
    return found !== undefined
  }

  async erase(
    userId: string,
    sessionIds: readonly string[],
    leftAt: Date
  ): Promise<void> {
    const playerIds = this.db
      .select({ id: player.id })
      .from(player)
      .where(eq(player.userId, userId))
    await this.db
      .update(teamPlayer)
      .set({ leftAt })
      .where(
        and(
          inArray(teamPlayer.sessionId, [...sessionIds]),
          inArray(teamPlayer.playerId, playerIds),
          isNull(teamPlayer.leftAt)
        )
      )
    await this.db
      .delete(sessionGoalkeeper)
      .where(
        and(
          inArray(sessionGoalkeeper.sessionId, [...sessionIds]),
          or(
            inArray(sessionGoalkeeper.playerId, playerIds),
            inArray(sessionGoalkeeper.replacementPlayerId, playerIds)
          )
        )
      )
    await this.db
      .delete(attendance)
      .where(
        and(
          inArray(attendance.sessionId, [...sessionIds]),
          inArray(attendance.playerId, playerIds)
        )
      )
  }
}
