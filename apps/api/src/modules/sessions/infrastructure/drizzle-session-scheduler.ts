import { and, between, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { gameSession, season, venue } from "../../../db/schema/index.js"
import type {
  NewSession,
  SchedulableVenue,
  SessionScheduler,
} from "../application/ports/session-scheduler.js"
import type { Period } from "../domain/game-day.js"
import type { ScheduledSession } from "../domain/scheduling.js"
import type { SessionConfig } from "../domain/session.js"
import { VENUE_COLUMNS, selectGroupConfig } from "./session-rows.js"

export class DrizzleSessionScheduler implements SessionScheduler {
  constructor(private readonly db: Database) {}

  /** The changes of venues lock the same row, so no venue is archived in between. */
  async lockConfig(groupId: string): Promise<SessionConfig> {
    const [config] = await selectGroupConfig(this.db, groupId).for("update")
    if (!config) throw new Error("Group without settings")
    return config
  }

  async hasInProgress(groupId: string): Promise<boolean> {
    const found = await this.db
      .select({ id: gameSession.id })
      .from(gameSession)
      .where(
        and(
          eq(gameSession.groupId, groupId),
          eq(gameSession.status, "in_progress")
        )
      )
      .limit(1)
    return found.length > 0
  }

  listBetween(
    groupId: string,
    { from, to }: Period
  ): Promise<ScheduledSession[]> {
    return this.db
      .select({ startsAt: gameSession.startsAt, status: gameSession.status })
      .from(gameSession)
      .where(
        and(
          eq(gameSession.groupId, groupId),
          between(gameSession.startsAt, from, to)
        )
      )
  }

  async findVenue(
    groupId: string,
    venueId: string
  ): Promise<SchedulableVenue | null> {
    const [found] = await this.db
      .select({ ...VENUE_COLUMNS, archivedAt: venue.archivedAt })
      .from(venue)
      .where(and(eq(venue.groupId, groupId), eq(venue.id, venueId)))
    if (!found) return null
    const { archivedAt, ...details } = found
    return { ...details, isArchived: archivedAt !== null }
  }

  async create(
    groupId: string,
    { config, ...session }: NewSession
  ): Promise<string> {
    const seasonId = await this.findOpenSeason(groupId)
    const [created] = await this.db
      .insert(gameSession)
      .values({ ...session, ...config, groupId, seasonId })
      .returning({ id: gameSession.id })
    if (!created) throw new Error("Session was not created")
    return created.id
  }

  private async findOpenSeason(groupId: string): Promise<string> {
    const [open] = await this.db
      .select({ id: season.id })
      .from(season)
      .where(and(eq(season.groupId, groupId), eq(season.status, "open")))
    if (!open) throw new Error("Group without an open season")
    return open.id
  }
}
