import {
  and,
  count,
  countDistinct,
  eq,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  matchEvent,
  matchPlayer,
} from "../../../db/schema/index.js"
import type {
  GoalHistory,
  GoalTally,
} from "../application/ports/goal-history.js"

/** Only of the sessions that are closed. */
export class DrizzleGoalHistory implements GoalHistory {
  constructor(private readonly db: Database) {}

  /** A single statement, so that no goal is counted without the match it is from. */
  listTallies(groupId: string): Promise<GoalTally[]> {
    const scored = this.goalsByPlayer(groupId)
    const played = this.matchesByPlayer(groupId)
    return this.db
      .select({
        playerId: played.playerId,
        goals: sql`coalesce(${scored.goals}, 0)`.mapWith(Number),
        matches: played.matches,
      })
      .from(played)
      .leftJoin(scored, eq(scored.playerId, played.playerId))
  }

  private matchesByPlayer(groupId: string) {
    return this.db
      .select({
        playerId: matchPlayer.playerId,
        matches: countDistinct(matchPlayer.matchId).as("matches"),
      })
      .from(matchPlayer)
      .innerJoin(gameSession, isClosed(matchPlayer))
      .where(eq(matchPlayer.groupId, groupId))
      .groupBy(matchPlayer.playerId)
      .as("played")
  }

  private goalsByPlayer(groupId: string) {
    return this.db
      .select({
        playerId: matchEvent.playerId,
        goals: count().as("goals"),
      })
      .from(matchEvent)
      .innerJoin(gameSession, isClosed(matchEvent))
      .where(
        and(
          eq(matchEvent.groupId, groupId),
          eq(matchEvent.type, "goal"),
          isNull(matchEvent.voidedAt)
        )
      )
      .groupBy(matchEvent.playerId)
      .as("scored")
  }
}

function isClosed({
  groupId,
  sessionId,
}: typeof matchPlayer | typeof matchEvent): SQL | undefined {
  return and(
    eq(gameSession.groupId, groupId),
    eq(gameSession.id, sessionId),
    eq(gameSession.status, "closed")
  )
}
