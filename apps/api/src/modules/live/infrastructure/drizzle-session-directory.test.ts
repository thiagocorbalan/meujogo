import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleSessionDirectory } from "./drizzle-session-directory.js"

describe("DrizzleSessionDirectory", () => {
  it.each([
    [[["tonight"]], true],
    [[], false],
  ])("finds the session only by its group too: %j", async (rows, expected) => {
    const { db, queries } = databaseAnswering(() => rows)

    const found = await new DrizzleSessionDirectory(db).has({
      groupId: "group_1",
      sessionId: "tonight",
    })

    expect(found).toBe(expected)
    expect(queries).toEqual([
      {
        text: expect.stringMatching(/"group_id" = \$1 and .*"id" = \$2/),
        params: ["group_1", "tonight"],
      },
    ])
  })
})
