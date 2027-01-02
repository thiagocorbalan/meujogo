import { and, eq, inArray, type SQL } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  gameSession,
  groupSettings,
  sessionGoalkeeper,
  venue,
} from "../../../db/schema/index.js"
import type { SessionRef } from "../application/session-ref.js"
import {
  NOT_STARTED_STATUSES,
  OPEN_STATUSES,
} from "../domain/session-status.js"

export const VENUE_COLUMNS = {
  id: venue.id,
  name: venue.name,
  address: venue.address,
  mapsUrl: venue.mapsUrl,
}

const SESSION_COLUMNS = {
  id: gameSession.id,
  startsAt: gameSession.startsAt,
  status: gameSession.status,
  matchFormat: gameSession.matchFormat,
  plannedMatches: gameSession.plannedMatches,
  venue: VENUE_COLUMNS,
  config: configColumnsOf(gameSession),
}

export function selectSessions(db: Database) {
  return db
    .select(SESSION_COLUMNS)
    .from(gameSession)
    .innerJoin(venue, eq(venue.id, gameSession.venueId))
}

export function selectGroupConfig(db: Database, groupId: string) {
  return db
    .select(configColumnsOf(groupSettings))
    .from(groupSettings)
    .where(eq(groupSettings.groupId, groupId))
}

export function isSession({ groupId, sessionId }: SessionRef): SQL | undefined {
  return and(eq(gameSession.groupId, groupId), eq(gameSession.id, sessionId))
}

export function isGoalkeeperOf({
  groupId,
  sessionId,
}: SessionRef): SQL | undefined {
  return and(
    eq(sessionGoalkeeper.groupId, groupId),
    eq(sessionGoalkeeper.sessionId, sessionId)
  )
}

export function isOfGroup(groupId: string): SQL {
  return eq(gameSession.groupId, groupId)
}

export function isNotStarted(): SQL {
  return inArray(gameSession.status, [...NOT_STARTED_STATUSES])
}

export function isOpen(): SQL {
  return inArray(gameSession.status, [...OPEN_STATUSES])
}

export function isInProgress(groupId: string): SQL | undefined {
  return and(
    eq(gameSession.groupId, groupId),
    eq(gameSession.status, "in_progress")
  )
}

function configColumnsOf<
  Table extends typeof gameSession | typeof groupSettings,
>(table: Table) {
  return {
    fieldPlayersPerTeam: table.fieldPlayersPerTeam,
    maxTeams: table.maxTeams,
    sessionDurationMin: table.sessionDurationMin,
    matchDurationMin: table.matchDurationMin,
    changeoverEnabled: table.changeoverEnabled,
    changeoverMin: table.changeoverMin,
    goalkeeperMode: table.goalkeeperMode,
    rotationMode: table.rotationMode,
    leftoverPolicy: table.leftoverPolicy,
    assistsEnabled: table.assistsEnabled,
    drawMode: table.drawMode,
    eloKFactor: table.eloKFactor,
  }
}
