import { desc, eq } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { season } from "../../../db/schema/index.js"
import type { SeasonReader } from "../application/ports/season-reader.js"
import type { OpenSession } from "../domain/season-closing.js"
import type { Season, SeasonRef } from "../domain/season.js"
import {
  isSeason,
  selectOpenSessions,
  selectSeasons,
  toOpenSession,
} from "./season-rows.js"

export class DrizzleSeasonReader implements SeasonReader {
  constructor(private readonly db: Database) {}

  listSeasons(groupId: string): Promise<Season[]> {
    return selectSeasons(this.db)
      .where(eq(season.groupId, groupId))
      .orderBy(
        desc(eq(season.status, "open")),
        desc(season.startsOn),
        // Two seasons may start on the same day.
        desc(season.createdAt)
      )
  }

  async findSeason(ref: SeasonRef): Promise<Season | null> {
    const [found] = await selectSeasons(this.db).where(isSeason(ref))
    return found ?? null
  }

  async listOpenSessions(ref: SeasonRef): Promise<OpenSession[]> {
    const rows = await selectOpenSessions(this.db, ref)
    return rows.map(toOpenSession)
  }
}
