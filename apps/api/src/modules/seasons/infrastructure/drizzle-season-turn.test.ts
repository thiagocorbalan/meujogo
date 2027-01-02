import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleSeasonTurn } from "./drizzle-season-turn.js"

const REF = { groupId: "racha", seasonId: "2026" }

function turnAnswering(rows: unknown[][]) {
  const { db, queries } = databaseAnswering(() => rows)
  return { turn: new DrizzleSeasonTurn(db), queries }
}

describe("DrizzleSeasonTurn", () => {
  it("locks the settings of the group, as who schedules a session does", async () => {
    const { turn, queries } = turnAnswering([["racha"]])

    await turn.lockGroup("racha")

    expect(queries[0]?.text).toMatch(/from "group_settings" .* for update$/)
    expect(queries[0]?.params).toEqual(["racha"])
  })

  it("locks the season only inside the group (RN-002)", async () => {
    const { turn, queries } = turnAnswering([])

    await expect(turn.lockSeason(REF)).resolves.toBeNull()
    expect(queries[0]?.text).toMatch(
      /where \("season"."group_id" = \$1 and "season"."id" = \$2\) for no key update$/
    )
    expect(queries[0]?.params).toEqual(["racha", "2026"])
  })

  it("locks every session that is not over, in the order of the ids", async () => {
    const { turn, queries } = turnAnswering([["s1", "drawn"]])

    await expect(turn.lockOpenSessions(REF)).resolves.toEqual([
      { id: "s1", status: "drawn" },
    ])
    expect(queries[0]?.text).toMatch(
      /order by "game_session"."id" for no key update$/
    )
    expect(queries[0]?.params).toEqual([
      ...["racha", "2026"],
      ...["preparing", "drawn", "in_progress"],
    ])
  })

  it("moves only sessions of the season, and asks nothing without any", async () => {
    const { turn, queries } = turnAnswering([])

    await turn.moveSessions(REF, "2027", [])
    expect(queries).toEqual([])

    await turn.moveSessions(REF, "2027", ["s1"])
    expect(queries[0]?.text).toContain(
      `where (("game_session"."group_id" = $3 and "game_session"."season_id" = $4) and "game_session"."id" in ($5))`
    )
  })
})
