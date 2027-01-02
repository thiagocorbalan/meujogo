import { and, asc, eq, inArray, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { Database } from "../../../db/database.js"
import { gameSession, groupSettings, season } from "../../../db/schema/index.js"
import type { SeasonTurn } from "../application/ports/season-turn.js"
import type { OpenSession } from "../domain/season-closing.js"
import type {
  NewSeason,
  Season,
  SeasonRef,
  SeasonStatus,
} from "../domain/season.js"
import {
  isInSeason,
  isSeason,
  selectOpenSessions,
  selectSeasons,
  toOpenSession,
} from "./season-rows.js"

export class DrizzleSeasonTurn implements SeasonTurn {
  constructor(private readonly db: Database) {}

  /** Whoever schedules a session locks the same row before looking for the open season. */
  async lockGroup(groupId: string): Promise<void> {
    const [locked] = await this.db
      .select({ groupId: groupSettings.groupId })
      .from(groupSettings)
      .where(eq(groupSettings.groupId, groupId))
      .for("update")
    if (!locked) throw new Error("Group without settings")
  }

  async lockSeason(ref: SeasonRef): Promise<SeasonStatus | null> {
    const [locked] = await this.db
      .select({ status: season.status })
      .from(season)
      .where(isSeason(ref))
      .for("no key update")
    return locked?.status ?? null
  }

  async lockOpenSessions(ref: SeasonRef): Promise<OpenSession[]> {
    const locked = await selectOpenSessions(this.db, ref).for("no key update")
    return locked.map(toOpenSession)
  }

  async closeSeason(ref: SeasonRef, endsOn: string): Promise<void> {
    await this.db
      .update(season)
      .set({ status: "closed", endsOn })
      .where(isSeason(ref))
  }

  async openSeason(
    groupId: string,
    { name, startsOn }: NewSeason
  ): Promise<Season> {
    const [opened] = await this.db
      .insert(season)
      .values({ groupId, name, startsOn, status: "open" })
      .returning({ id: season.id })
    if (!opened) throw new Error("Season was not opened")
    return {
      ...{ id: opened.id, name, startsOn },
      ...{ endsOn: null, status: "open", closedSessions: 0 },
    }
  }

  async moveSessions(
    from: SeasonRef,
    toSeasonId: string,
    sessionIds: readonly string[]
  ): Promise<void> {
    if (sessionIds.length === 0) return
    await this.db
      .update(gameSession)
      .set({ seasonId: toSeasonId })
      .where(and(isInSeason(from), inArray(gameSession.id, [...sessionIds])))
  }

  async findNextSeason(ref: SeasonRef): Promise<Season | null> {
    const closed = alias(season, "closed_season")
    const [next] = await selectSeasons(this.db)
      .innerJoin(
        closed,
        and(eq(closed.groupId, season.groupId), eq(closed.id, ref.seasonId))
      )
      .where(
        and(
          eq(season.groupId, ref.groupId),
          // Seasons closed on the day they started share it, and only the creation tells them apart.
          sql`(${season.startsOn}, ${season.createdAt}) > (${closed.startsOn}, ${closed.createdAt})`
        )
      )
      .orderBy(asc(season.startsOn), asc(season.createdAt))
      .limit(1)
    return next ?? null
  }
}
