import type { ClockPause, MatchEvent } from "@meujogo/engines"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  match,
  matchEvent,
  matchPause,
  matchPlayer,
} from "../../../db/schema/index.js"
import type {
  DayRankingReader,
  SessionStay,
} from "../application/ports/day-ranking-reader.js"
import type { SessionRef } from "../application/session-ref.js"
import { EVENT_COLUMNS, toEvent } from "./drizzle-match-events.js"

/** The ones that count for a player. */
const COUNTED_TYPES = [
  "goal",
  "own_goal",
  "missed_penalty",
] as const satisfies readonly MatchEvent["type"][]

export class DrizzleDayRanking implements DayRankingReader {
  constructor(private readonly db: Database) {}

  listSessionStays({ groupId, sessionId }: SessionRef): Promise<SessionStay[]> {
    return this.db
      .select({
        matchId: matchPlayer.matchId,
        playerId: matchPlayer.playerId,
        teamId: matchPlayer.teamId,
        role: matchPlayer.role,
        enteredAtS: matchPlayer.enteredAtS,
        leftAtS: matchPlayer.leftAtS,
      })
      .from(matchPlayer)
      .where(
        and(
          eq(matchPlayer.groupId, groupId),
          eq(matchPlayer.sessionId, sessionId)
        )
      )
      .orderBy(asc(matchPlayer.createdAt), asc(matchPlayer.id))
  }

  async listSessionPauses({
    groupId,
    sessionId,
  }: SessionRef): Promise<Map<string, ClockPause[]>> {
    const rows = await this.db
      .select({
        matchId: matchPause.matchId,
        clientEventId: matchPause.clientEventId,
        pausedAt: matchPause.pausedAt,
        resumedAt: matchPause.resumedAt,
      })
      .from(matchPause)
      .innerJoin(
        match,
        and(
          eq(match.groupId, matchPause.groupId),
          eq(match.id, matchPause.matchId)
        )
      )
      .where(
        and(eq(matchPause.groupId, groupId), eq(match.sessionId, sessionId))
      )
    return byMatch(rows, ({ clientEventId, pausedAt, resumedAt }) => ({
      clientEventId,
      pausedAt: pausedAt.getTime(),
      resumedAt: resumedAt?.getTime() ?? null,
    }))
  }

  async listSessionEvents({
    groupId,
    sessionId,
  }: SessionRef): Promise<Map<string, MatchEvent[]>> {
    const rows = await this.db
      .select({ matchId: matchEvent.matchId, ...EVENT_COLUMNS })
      .from(matchEvent)
      .where(
        and(
          eq(matchEvent.groupId, groupId),
          eq(matchEvent.sessionId, sessionId),
          inArray(matchEvent.type, [...COUNTED_TYPES]),
          isNull(matchEvent.voidedAt)
        )
      )
      .orderBy(asc(matchEvent.createdAt), asc(matchEvent.id))
    return byMatch(rows, toEvent)
  }
}

function byMatch<Row extends { readonly matchId: string }, Item>(
  rows: readonly Row[],
  toItem: (row: Row) => Item
): Map<string, Item[]> {
  const items = new Map<string, Item[]>()
  for (const row of rows) {
    const known = items.get(row.matchId)
    if (known) known.push(toItem(row))
    else items.set(row.matchId, [toItem(row)])
  }
  return items
}
