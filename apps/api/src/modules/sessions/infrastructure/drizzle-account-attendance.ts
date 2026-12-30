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
import { isNotStarted } from "./session-rows.js"

/** Crosses the groups of the account, and touches only the players that are its own. */
export class DrizzleAccountAttendance implements AccountAttendance {
  constructor(private readonly db: Database) {}

  async lockSessions(userId: string): Promise<string[]> {
    const groupIds = this.db
      .select({ id: player.groupId })
      .from(player)
      .where(eq(player.userId, userId))
    const locked = await this.db
      .select({ id: gameSession.id })
      .from(gameSession)
      .where(and(inArray(gameSession.groupId, groupIds), isNotStarted()))
      .orderBy(asc(gameSession.id))
      .for("no key update")
    return locked.map(({ id }) => id)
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
