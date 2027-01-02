import { PgDialect, getTableConfig } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../database.js"
import { gameSession } from "./game-sessions.js"

describe("game_session", () => {
  it("is of short matches unless told otherwise (RN-241)", () => {
    expect(gameSession.matchFormat.enumValues).toEqual(["short", "single"])
    expect(gameSession.matchFormat.notNull).toBe(true)
    expect(gameSession.matchFormat.default).toBe("short")
  })

  it.each([
    [
      "plans one match when there is a single one (RN-241)",
      "game_session_single_match",
      `"game_session"."match_format" <> 'single' or "game_session"."planned_matches" = 1`,
    ],
    [
      "has a photo of the champion only once closed (RN-242)",
      "game_session_champion_photo_closed",
      `"game_session"."champion_photo_key" is null or "game_session"."status" = 'closed'`,
    ],
  ])("%s", (_case, name, condition) => {
    const rule = getTableConfig(gameSession).checks.find(
      (check) => check.name === name
    )
    const dialect = new PgDialect({ casing: DATABASE_CASING })

    expect(rule && dialect.sqlToQuery(rule.value).sql).toBe(condition)
  })
})
