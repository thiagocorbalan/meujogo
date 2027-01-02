import { expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleSeasonReader } from "./drizzle-season-reader.js"

const ref = { groupId: "group_1", seasonId: "season_1" }

it.each([
  [
    [["season_1", "2027", "2027-01-10", null, "open", 3]],
    {
      ...{ id: "season_1", name: "2027", startsOn: "2027-01-10" },
      ...{ endsOn: null, status: "open", closedSessions: 3 },
    },
  ],
  [[], null],
])("finds the season in %j, only in the group", async (rows, season) => {
  const { db, queries } = databaseAnswering(() => rows)

  await expect(new DrizzleSeasonReader(db).findSeason(ref)).resolves.toEqual(
    season
  )

  expect(queries[0]?.params).toEqual(["closed", "group_1", "season_1"])
  expect(queries[0]?.text).toContain(
    `where ("season"."group_id" = $2 and "season"."id" = $3)`
  )
})
