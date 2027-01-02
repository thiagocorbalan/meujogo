import { and, count, eq, inArray, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession, season } from "../../../db/schema/index.js"
import type { OpenSession } from "../domain/season-closing.js"
import type { SeasonRef } from "../domain/season.js"

const OPEN_STATUSES = [
  "preparing",
  "drawn",
  "in_progress",
] as const satisfies readonly OpenSession["status"][]

export function selectSeasons(db: Database) {
  return db
    .select({
      id: season.id,
      name: season.name,
      startsOn: season.startsOn,
      endsOn: season.endsOn,
      status: season.status,
      closedSessions: count(gameSession.id),
    })
    .from(season)
    .leftJoin(
      gameSession,
      and(
        eq(gameSession.groupId, season.groupId),
        eq(gameSession.seasonId, season.id),
        eq(gameSession.status, "closed")
      )
    )
    .groupBy(season.id)
}

export function selectOpenSessions(db: Database, ref: SeasonRef) {
  return db
    .select({ id: gameSession.id, status: gameSession.status })
    .from(gameSession)
    .where(
      and(isInSeason(ref), inArray(gameSession.status, [...OPEN_STATUSES]))
    )
    .orderBy(gameSession.id)
}

export function toOpenSession({
  id,
  status,
}: {
  id: string
  status: string
}): OpenSession {
  const open = OPEN_STATUSES.find((candidate) => candidate === status)
  if (!open) throw new Error("Session that is over among the open ones")
  return { id, status: open }
}

export function isSeason({ groupId, seasonId }: SeasonRef): SQL | undefined {
  return and(eq(season.groupId, groupId), eq(season.id, seasonId))
}

export function isInSeason({ groupId, seasonId }: SeasonRef): SQL | undefined {
  return and(
    eq(gameSession.groupId, groupId),
    eq(gameSession.seasonId, seasonId)
  )
}
