import { eq } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Database } from "../../db/database.js"
import { gameSession, season } from "../../db/schema/index.js"
import {
  Group,
  MIGRATIONS,
  SERVER_URL,
  createDatabase,
  type TestDatabase,
} from "../../testing/postgres-group.js"
import { DrizzleDayRanking } from "./infrastructure/drizzle-day-ranking.js"

describe.skipIf(!SERVER_URL)("the previous nights in Postgres (RN-226)", () => {
  let database: TestDatabase
  let db: Database

  beforeAll(async () => {
    database = await createDatabase()
    db = database.pooled
    await migrate(db, { migrationsFolder: MIGRATIONS })
  })

  afterAll(() => database?.drop())

  it("are the closed ones before it, by start and across the seasons", async () => {
    const group = await new Group(db).save()
    const played = async (...args: Parameters<Group["session"]>) => {
      const sessionId = await group.session(...args)
      await group.match(sessionId, "a")
      return sessionId
    }
    const [lastYear] = await db
      .insert(season)
      .values({
        ...{ groupId: group.groupId, name: "2025", status: "closed" },
        ...{ startsOn: "2025-01-10", endsOn: "2025-12-20" },
      })
      .returning({ id: season.id })
    const first = await played("closed", { seasonId: lastYear?.id })
    const moved = await played("closed")
    const second = await played("closed")
    await played("canceled")
    await played("in_progress")
    const current = await played("closed")
    await played("closed")
    await setStart(moved, "2026-01-02T23:00:00Z")

    const nights = await new DrizzleDayRanking(db).listPreviousNights({
      ...{ groupId: group.groupId, sessionId: current },
    })

    const teams = [second, first, moved].map(
      (sessionId) => group.teamsOf(sessionId).teamAId
    )
    expect(nights.map(({ matches }) => matches[0]?.teamAId)).toEqual(teams)
  })

  const setStart = (sessionId: string, startsAt: string) =>
    db
      .update(gameSession)
      .set({ startsAt: new Date(startsAt) })
      .where(eq(gameSession.id, sessionId))
})
