import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleGroupFlagReader } from "./drizzle-group-flag-reader.js"

describe("DrizzleGroupFlagReader", () => {
  it("reads every flag with the exception of the group", async () => {
    const { db, queries } = databaseAnswering(() => [
      ["a", true, null],
      ["b", false, true],
    ])

    await expect(
      new DrizzleGroupFlagReader(db).listFor("group_1")
    ).resolves.toEqual([
      { key: "a", enabledByDefault: true, override: null },
      { key: "b", enabledByDefault: false, override: true },
    ])
    expect(queries).toEqual([
      {
        text:
          `select "feature_flag"."key", "feature_flag"."enabled_by_default", "feature_flag_override"."enabled" ` +
          `from "feature_flag" left join "feature_flag_override" ` +
          `on ("feature_flag_override"."flag_key" = "feature_flag"."key" and "feature_flag_override"."group_id" = $1) ` +
          `order by "feature_flag"."key" asc`,
        params: ["group_1"],
      },
    ])
  })
})
