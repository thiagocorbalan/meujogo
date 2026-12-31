import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzlePlayerRegistry } from "./drizzle-player-registry.js"
import { DrizzleSessionResults } from "./drizzle-session-results.js"

const AT = new Date("2026-12-29T15:00:00Z")
const ref = { groupId: "group_1", sessionId: "session_1" }
const SCOPE = ["group_1", "session_1"]
const STANDING = {
  ...{ teamId: "team_1", position: 1, points: 4, matches: 2 },
  ...{ wins: 1, draws: 1, losses: 0 },
  ...{ goalsFor: 3, goalsAgainst: 1, goalDifference: 2, isChampion: true },
}
const CHANGE = { playerId: "ana", before: 1200, delta: 15.5, after: 1216 }

function using(answer: (text: string) => unknown[][] = () => []) {
  const { db, queries } = databaseAnswering(answer)
  return { db, results: new DrizzleSessionResults(db), queries }
}

describe("DrizzleSessionResults (RN-002)", () => {
  it("saves the change of the ELO as the engine gave it", async () => {
    const { results, queries } = using()

    await results.saveStandings(ref, [STANDING])
    await results.saveElo(ref, [CHANGE])

    const [standings, elo] = queries
    expect(standings?.text).toMatch(/^insert into "session_standing" /)
    expect(standings?.params).toEqual([
      ...SCOPE,
      ...["team_1", 1, 4, 1, 1, 0, 3, 1, true],
    ])
    expect(elo?.text).toMatch(/^insert into "session_elo" /)
    expect(elo?.params).toEqual([...SCOPE, "ana", 1200, 15.5, 1216])
  })

  it("gives the players of the group the saved ELO in one statement", async () => {
    const { results, queries } = using()

    await results.applyElo(ref)

    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toMatch(
      /^update "player" set "elo" = "session_elo"."elo_after"/
    )
    expect(queries[0]?.text).toContain(
      `"player"."group_id" = "session_elo"."group_id" and "player"."id" = "session_elo"."player_id"`
    )
    expect(queries[0]?.params.slice(-2)).toEqual(SCOPE)
  })

  it("lists the stays in the order they were recorded", async () => {
    const { results, queries } = using()

    await results.listStays(ref)

    expect(queries[0]?.text).toMatch(
      /order by "match_player"\."created_at" asc, "match_player"\."id" asc$/
    )
    expect(queries[0]?.params).toEqual(SCOPE)
  })

  it("closes only the session of the group", async () => {
    const { results, queries } = using()

    await results.closeSession(ref, AT)

    expect(queries[0]?.text).toMatch(/^update "game_session" set "status" = /)
    expect(queries[0]?.params).toEqual([
      ...["closed", AT.toISOString(), expect.anything()],
      ...SCOPE,
    ])
  })

  it("reads what was saved, best first", async () => {
    const { results, queries } = using((text) => {
      if (text.includes(`from "session_standing"`)) {
        return [["team_1", 1, 4, 1, 1, 0, 3, 1, true]]
      }
      if (text.includes(`from "session_elo"`))
        return [["ana", 1200, 15.5, 1216]]
      return [[AT.toISOString()]]
    })

    await expect(results.findResult(ref)).resolves.toEqual({
      ...{ closedAt: AT, standings: [STANDING], elo: [CHANGE] },
    })
    const [session, standings, elo] = queries
    expect(session?.params).toEqual([...SCOPE, "closed"])
    expect(standings?.text).toMatch(
      /order by "session_standing"."position" asc, "team"."position" asc$/
    )
    expect(standings?.params).toEqual(SCOPE)
    expect(elo?.params).toEqual(SCOPE)
  })

  it("has no result while the session is not closed", async () => {
    await expect(using().results.findResult(ref)).resolves.toBeNull()
  })

  it("reads who played in the session, and who in the group is not rated", async () => {
    const { results, queries } = using((text) =>
      text.includes(`from "match_player"`)
        ? [["match_1", "ana", "team_1", "outfield", 0]]
        : [["bia"]]
    )

    await expect(results.listStays(ref)).resolves.toEqual([
      {
        ...{ matchId: "match_1", playerId: "ana", teamId: "team_1" },
        ...{ role: "outfield", enteredAtS: 0 },
      },
    ])
    await expect(results.listUnratedIds("group_1")).resolves.toEqual(
      new Set(["bia"])
    )
    expect(queries.map(({ params }) => params)).toEqual([SCOPE, ["group_1"]])
    expect(queries[1]?.text).toContain(
      `"attributes_rated_at" is null and "player"."removed_at" is null`
    )
  })
})

it("locks who played in the group by id", async () => {
  const { db, queries } = using()

  await new DrizzlePlayerRegistry(db).lockAll("group_1", ["bia", "ana"])

  expect(queries[0]?.text).toMatch(
    /in \(\$2, \$3\)\) order by "player"."id" asc for no key update$/
  )
  expect(queries[0]?.params).toEqual(["group_1", "bia", "ana"])
})
