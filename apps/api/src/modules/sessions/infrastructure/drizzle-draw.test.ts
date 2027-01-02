import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleDrawSources } from "./drizzle-draw-sources.js"
import { DrizzleDrawWriter } from "./drizzle-draw-writer.js"

const AT = new Date("2026-12-29T15:00:00Z")
const ref = { groupId: "group_1", sessionId: "session_1" }
const SHORT = { matchFormat: "short", plannedMatches: 6 } as const
const author = { changedBy: "mila", at: AT }
const BLUE = { name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
const RED = {
  name: "Time Vermelho",
  colorName: "Vermelho",
  colorHex: "#D93636",
}

function writing() {
  // Not in the order of the insert, which Postgres does not promise.
  const { db, queries } = databaseAnswering((text) =>
    text.startsWith(`insert into "team" `)
      ? [
          ["team_2", 2],
          ["team_1", 1],
        ]
      : []
  )
  return { writer: new DrizzleDrawWriter(db), queries }
}

const inSession = (table: string, first = 1) =>
  `"${table}"."group_id" = $${first} and "${table}"."session_id" = $${first + 1}`

describe("DrizzleDrawWriter (RN-002)", () => {
  it("clears the previous draw before the new one, only in the session of the group", async () => {
    const { writer, queries } = writing()

    await writer.saveDraw(
      ref,
      {
        teams: [
          { ...BLUE, playerIds: ["a"] },
          { ...RED, playerIds: ["b"] },
        ],
        queue: ["c"],
      },
      SHORT,
      author
    )

    const [setup, match, leave, erase, confirm, ...saved] = queries
    const [teams, join, enqueue, status] = saved
    expect(queries).toHaveLength(9)
    expect(setup?.text).toBe(
      `delete from "session_goalkeeper" where (${inSession("session_goalkeeper")})`
    )
    expect(match?.text).toMatch(
      /^update "game_session" set "match_format" = \$1, "planned_matches" = \$2, "first_team_a_id" = \$3, "first_team_b_id" = \$4, /
    )
    expect(match?.params.slice(0, 4)).toEqual(["short", 6, null, null])
    expect(match?.params.slice(-2)).toEqual(["group_1", "session_1"])
    expect(leave?.text).toBe(
      `delete from "team_player" where (${inSession("team_player")})`
    )
    expect(erase?.text).toBe(`delete from "team" where (${inSession("team")})`)
    expect(confirm?.text).toMatch(/^update "attendance" set /)
    expect(confirm?.text).toContain(inSession("attendance", 5))
    expect(confirm?.params.slice(-3)).toEqual([
      "group_1",
      "session_1",
      "queued",
    ])
    expect(teams?.params).toEqual([
      ...["group_1", "session_1", "Time Azul", "Azul", "#2F6FD6", 1],
      ...["group_1", "session_1", "Time Vermelho", "Vermelho", "#D93636", 2],
    ])
    expect(join?.params).toEqual([
      ...["group_1", "session_1", "team_1", "a", AT.toISOString()],
      ...["group_1", "session_1", "team_2", "b", AT.toISOString()],
    ])
    expect(enqueue?.text).toMatch(
      /on conflict \("session_id","player_id"\) do update set .* where "attendance"."group_id" = \$\d+$/
    )
    expect(enqueue?.params.slice(0, 6)).toEqual([
      ...["group_1", "session_1", "c", "queued", 1, "mila"],
    ])
    expect(status?.text).toContain(
      `where (${inSession("game_session", 3)}`.replace("session_id", "id")
    )
    expect(status?.params[0]).toBe("drawn")
  })

  it("saves a draw without a queue", async () => {
    const { writer, queries } = writing()
    const teams = [
      { ...BLUE, playerIds: ["a"] },
      { ...RED, playerIds: ["b"] },
    ]

    await writer.saveDraw(ref, { teams, queue: [] }, SHORT, author)

    expect(
      queries.some(({ text }) => text.startsWith(`insert into "attendance"`))
    ).toBe(false)
  })

  it("saves teams that everyone left", async () => {
    const { writer, queries } = writing()
    const teams = [
      { ...BLUE, playerIds: [] },
      { ...RED, playerIds: [] },
    ]

    await writer.saveDraw(ref, { teams, queue: [] }, SHORT, author)

    expect(
      queries.some(({ text }) => text.startsWith(`insert into "team_player"`))
    ).toBe(false)
  })

  it("discards the draw, and the session goes back to preparation", async () => {
    const { writer, queries } = writing()

    await writer.discardDraw(ref, SHORT, "mila")

    expect(queries.map(({ text }) => text.split(" set ")[0])).toEqual([
      `delete from "session_goalkeeper" where (${inSession("session_goalkeeper")})`,
      `update "game_session"`,
      `delete from "team_player" where (${inSession("team_player")})`,
      `delete from "team" where (${inSession("team")})`,
      `update "attendance"`,
      `update "game_session"`,
    ])
    expect(queries[1]?.params.slice(0, 4)).toEqual(["short", 6, null, null])
    expect(queries.at(-1)?.params[0]).toBe("preparing")
  })
})

describe("DrizzleDrawSources (RN-002)", () => {
  it("reads the attributes of the group", async () => {
    const { db, queries } = databaseAnswering(() => [
      ["a", "high", "attack", "slow"],
    ])

    await expect(
      new DrizzleDrawSources(db).readAttributes("group_1")
    ).resolves.toEqual(
      new Map([["a", { skill: "high", fieldPosition: "attack", pace: "slow" }]])
    )
    expect(queries[0]?.text).toMatch(/where "player"."group_id" = \$1$/)
    expect(queries[0]?.params).toEqual(["group_1"])
  })

  it("reads the vests of the venue of the session", async () => {
    const vests = [{ name: "Azul", hex: "#2F6FD6", isDefault: true }]
    const { db, queries } = databaseAnswering(() => [[vests]])

    await expect(new DrizzleDrawSources(db).readVestSet(ref)).resolves.toEqual(
      vests
    )
    expect(queries[0]?.text).toContain(
      `"venue"."group_id" = "game_session"."group_id" and "venue"."id" = "game_session"."venue_id"`
    )
    expect(queries[0]?.params).toEqual(["group_1", "session_1"])
  })
})
