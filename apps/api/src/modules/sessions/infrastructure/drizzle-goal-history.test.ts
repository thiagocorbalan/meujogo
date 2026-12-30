import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleGoalHistory } from "./drizzle-goal-history.js"

describe("DrizzleGoalHistory", () => {
  it("counts, in one statement, the goals and the matches of the closed sessions of the group", async () => {
    const { db, queries } = databaseAnswering(() => [["ana", "3", "2"]])

    await expect(
      new DrizzleGoalHistory(db).listTallies("group_1")
    ).resolves.toEqual([{ playerId: "ana", goals: 3, matches: 2 }])

    expect(queries).toHaveLength(1)
    const [query] = queries
    expect(query?.text).toContain(`count(distinct "match_player"."match_id")`)
    expect(query?.text).toContain(`"match_event"."voided_at" is null`)
    expect(query?.params).toEqual([
      ...["closed", "group_1"],
      ...["closed", "group_1", "goal"],
    ])
  })

  it("starts from who played, so that nobody has goals without a match", async () => {
    const { db, queries } = databaseAnswering(() => [])
    await new DrizzleGoalHistory(db).listTallies("group_1")
    expect(queries[0]?.text).toMatch(/\) "played" left join \(select/)
  })
})
