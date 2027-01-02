import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleSetup } from "./drizzle-setup.js"

const ref = { groupId: "group_1", sessionId: "session_1" }
const firstMatch = { teamAId: "team_1", teamBId: "team_2" }

const UPDATED_AT: unknown = expect.any(String)

const inSession = (table: string) =>
  `where ("${table}"."group_id" = $1 and "${table}"."session_id" = $2)`

function using(answer: (text: string) => unknown[][] = () => []) {
  const { db, queries } = databaseAnswering(answer)
  return { setup: new DrizzleSetup(db), queries }
}

describe("DrizzleSetup.readSetup (RN-002)", () => {
  it("reads the match and the goalkeepers of the session of the group", async () => {
    const { setup, queries } = using((text) =>
      text.includes(`from "game_session"`)
        ? [["team_1", "team_2"]]
        : [
            ["a", null, "keeper", null],
            [null, "team_2", "field", "queued"],
          ]
    )

    await expect(setup.readSetup(ref)).resolves.toEqual({
      firstMatch,
      goalkeepers: [
        { slot: { side: "a" }, playerId: "keeper", replacementId: undefined },
        {
          slot: { teamId: "team_2" },
          playerId: "field",
          replacementId: "queued",
        },
      ],
    })
    expect(queries[0]?.text).toContain(
      `where ("game_session"."group_id" = $1 and "game_session"."id" = $2)`
    )
    expect(queries[1]?.text).toContain(inSession("session_goalkeeper"))
    for (const { params } of queries) {
      expect(params).toEqual(["group_1", "session_1"])
    }
  })

  it.each([[[]], [[[null, null]]]])(
    "is empty before it is saved",
    async (rows) => {
      const { setup } = using(() => rows)

      await expect(setup.readSetup(ref)).resolves.toBe(null)
    }
  )
})

describe("DrizzleSetup.saveVests (RN-048)", () => {
  const BLUE = { name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" }
  const LOW = { name: "Time Breu", colorName: "Breu", colorHex: "#000001" }

  it("frees the colors before giving them, so that two teams can trade", async () => {
    const { setup, queries } = using((text) =>
      text.startsWith("select") ? [["#000000"], ["#2F6FD6"]] : []
    )

    await setup.saveVests(ref, [
      { teamId: "team_1", ...BLUE },
      { teamId: "team_2", ...LOW },
    ])

    const [colors, ...updates] = queries
    expect(colors?.text).toContain(inSession("team"))
    expect(updates.map(({ params }) => params)).toEqual([
      ["#000002", UPDATED_AT, "group_1", "session_1", "team_1"],
      ["#000003", UPDATED_AT, "group_1", "session_1", "team_2"],
      [
        "Time Azul",
        "Azul",
        "#2F6FD6",
        UPDATED_AT,
        "group_1",
        "session_1",
        "team_1",
      ],
      [
        "Time Breu",
        "Breu",
        "#000001",
        UPDATED_AT,
        "group_1",
        "session_1",
        "team_2",
      ],
    ])
    for (const { text } of updates) {
      expect(text).toMatch(
        /where \("team"."group_id" = \$\d and "team"."session_id" = \$\d and "team"."id" = \$\d\)$/
      )
    }
  })

  it("asks nothing when no team changes", async () => {
    const { setup, queries } = using()

    await setup.saveVests(ref, [])

    expect(queries).toEqual([])
  })
})

describe("DrizzleSetup.saveSetup (RN-050, RN-091)", () => {
  it("replaces the goalkeepers and the match, only in the session of the group", async () => {
    const { setup, queries } = using()

    await setup.saveSetup(ref, {
      firstMatch,
      goalkeepers: [
        { slot: { side: "a" }, playerId: "keeper" },
        {
          slot: { teamId: "team_2" },
          playerId: "field",
          replacementId: "queued",
        },
      ],
    })

    const [match, erase, insert] = queries
    expect(queries).toHaveLength(3)
    expect(match?.params).toEqual([
      ...["team_1", "team_2", UPDATED_AT],
      ...["group_1", "session_1"],
    ])
    expect(erase?.text).toBe(
      `delete from "session_goalkeeper" ${inSession("session_goalkeeper")}`
    )
    expect(insert?.params).toEqual([
      ...["group_1", "session_1", "a", "keeper"],
      ...["group_1", "session_1", "team_2", "field", "queued"],
    ])
  })

  it("saves a match without goalkeepers", async () => {
    const { setup, queries } = using()

    await setup.saveSetup(ref, { firstMatch, goalkeepers: [] })

    expect(queries.some(({ text }) => text.startsWith("insert"))).toBe(false)
  })
})

describe("DrizzleSetup.savePlan (RN-241)", () => {
  it("saves the format with its number of matches, only in the session of the group", async () => {
    const { setup, queries } = using()

    await setup.savePlan(ref, { matchFormat: "single", plannedMatches: 1 })

    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toMatch(
      /^update "game_session" set "match_format" = \$1, "planned_matches" = \$2, /
    )
    expect(queries[0]?.text).toContain(
      `where ("game_session"."group_id" = $4 and "game_session"."id" = $5)`
    )
    expect(queries[0]?.params).toEqual([
      ...["single", 1, UPDATED_AT],
      ...["group_1", "session_1"],
    ])
  })
})
