import type { ClockPause, MatchEvent } from "@meujogo/engines"
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  match,
  matchEvent,
  matchPause,
  matchPlayer,
} from "../../../db/schema/index.js"
import type {
  DayRankingReader,
  PreviousMatch,
  SessionStay,
} from "../application/ports/day-ranking-reader.js"
import type { SessionRef } from "../application/session-ref.js"
import { EVENT_COLUMNS, toEvent } from "./drizzle-match-events.js"

type EventType = MatchEvent["type"]

const GOAL_TYPES = ["goal", "own_goal"] as const satisfies readonly EventType[]

/** The ones that count for a player. */
const COUNTED_TYPES = [
  ...GOAL_TYPES,
  "missed_penalty",
] as const satisfies readonly EventType[]

/** Which sessions to read, by the column that has their id. */
type SessionsFilter = (sessionId: AnyColumn) => SQL

export class DrizzleDayRanking implements DayRankingReader {
  constructor(private readonly db: Database) {}

  listSessionStays({ groupId, sessionId }: SessionRef): Promise<SessionStay[]> {
    return this.listStays(groupId, (column) => eq(column, sessionId))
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

  listSessionEvents({
    groupId,
    sessionId,
  }: SessionRef): Promise<Map<string, MatchEvent[]>> {
    return this.listEvents(
      groupId,
      (column) => eq(column, sessionId),
      COUNTED_TYPES
    )
  }

  async listPreviousNights(
    ref: SessionRef
  ): Promise<(readonly PreviousMatch[])[]> {
    const isPrevious: SessionsFilter = (column) =>
      inArray(column, this.previousSessionsOf(ref))
    const matches = await this.listMatchesBefore(ref)
    const stays = byMatch(
      await this.listStays(ref.groupId, isPrevious),
      (stay) => stay
    )
    const goals = await this.listEvents(ref.groupId, isPrevious, GOAL_TYPES)
    const nights = groupRows(
      matches,
      ({ sessionId }) => sessionId,
      (played): PreviousMatch => ({
        ...played,
        stays: stays.get(played.id) ?? [],
        goals: goals.get(played.id) ?? [],
      })
    )
    return [...nights.values()]
  }

  private previousSessionsOf({ groupId, sessionId }: SessionRef) {
    const current = alias(gameSession, "current_session")
    const startOfCurrent = this.db
      .select({ startsAt: current.startsAt, id: current.id })
      .from(current)
      .where(and(eq(current.groupId, groupId), eq(current.id, sessionId)))
    return this.db
      .select({ id: gameSession.id })
      .from(gameSession)
      .where(
        and(
          eq(gameSession.groupId, groupId),
          eq(gameSession.status, "closed"),
          sql`(${gameSession.startsAt}, ${gameSession.id}) < (${startOfCurrent})`
        )
      )
  }

  private listMatchesBefore(ref: SessionRef) {
    return this.db
      .select({
        id: match.id,
        sessionId: match.sessionId,
        teamAId: match.teamAId,
        teamBId: match.teamBId,
        startedAt: match.startedAt,
        endedAt: match.endedAt,
      })
      .from(match)
      .innerJoin(
        gameSession,
        and(
          eq(gameSession.groupId, match.groupId),
          eq(gameSession.id, match.sessionId)
        )
      )
      .where(
        and(
          eq(match.groupId, ref.groupId),
          inArray(match.sessionId, this.previousSessionsOf(ref))
        )
      )
      .orderBy(
        desc(gameSession.startsAt),
        desc(gameSession.id),
        asc(match.number)
      )
  }

  private listStays(
    groupId: string,
    isInSessions: SessionsFilter
  ): Promise<SessionStay[]> {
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
          isInSessions(matchPlayer.sessionId)
        )
      )
      .orderBy(asc(matchPlayer.createdAt), asc(matchPlayer.id))
  }

  private async listEvents(
    groupId: string,
    isInSessions: SessionsFilter,
    types: readonly EventType[]
  ): Promise<Map<string, MatchEvent[]>> {
    const rows = await this.db
      .select({ matchId: matchEvent.matchId, ...EVENT_COLUMNS })
      .from(matchEvent)
      .where(
        and(
          eq(matchEvent.groupId, groupId),
          isInSessions(matchEvent.sessionId),
          inArray(matchEvent.type, [...types]),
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
  return groupRows(rows, ({ matchId }) => matchId, toItem)
}

/** In the order in which each key first appears. */
function groupRows<Row, Item>(
  rows: readonly Row[],
  keyOf: (row: Row) => string,
  toItem: (row: Row) => Item
): Map<string, Item[]> {
  const items = new Map<string, Item[]>()
  for (const row of rows) {
    const known = items.get(keyOf(row))
    if (known) known.push(toItem(row))
    else items.set(keyOf(row), [toItem(row)])
  }
  return items
}
