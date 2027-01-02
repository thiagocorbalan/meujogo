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

  it("plans one match when there is a single one (RN-241)", () => {
    const rule = getTableConfig(gameSession).checks.find(
      ({ name }) => name === "game_session_single_match"
    )
    const dialect = new PgDialect({ casing: DATABASE_CASING })

    expect(rule && dialect.sqlToQuery(rule.value).sql).toBe(
      `"game_session"."match_format" <> 'single' or "game_session"."planned_matches" = 1`
    )
  })
})
