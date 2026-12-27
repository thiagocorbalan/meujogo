import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { DrizzleGroupMembershipReader } from "./drizzle-group-membership-reader.js"

function readerAnswering(rows: unknown[][]) {
  const queries: { text: string; params: unknown[] }[] = []
  const client = {
    query: async ({ text }: { text: string }, params: unknown[]) => {
      queries.push({ text, params })
      return { rows }
    },
  }
  const db = drizzle({
    client: client as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { memberships: new DrizzleGroupMembershipReader(db), queries }
}

describe("DrizzleGroupMembershipReader (RN-002)", () => {
  it("returns the group, the membership and the role", async () => {
    const { memberships } = readerAnswering([
      ["group_1", "racha", "member_1", "admin"],
    ])

    await expect(
      memberships.findActive({ slug: "racha", userId: "user_1" })
    ).resolves.toEqual({
      groupId: "group_1",
      slug: "racha",
      memberId: "member_1",
      role: "admin",
    })
  })

  it("returns null without a row", async () => {
    const { memberships } = readerAnswering([])

    await expect(
      memberships.findActive({ slug: "racha", userId: "user_1" })
    ).resolves.toBeNull()
  })

  it("filters by current or old slug, account and active membership, never in a closed group (RN-238)", async () => {
    const { memberships, queries } = readerAnswering([])

    await memberships.findActive({ slug: "racha", userId: "user_1" })

    expect(queries).toHaveLength(1)
    expect(queries[0]?.text).toContain(
      `inner join "group" on "group_member"."group_id" = "group"."id"`
    )
    expect(queries[0]?.text).toContain(
      `where (("group"."slug" = $1 or "group"."id" in ` +
        `(select "group_id" from "group_slug_history" where "group_slug_history"."slug" = $2)) ` +
        `and "group_member"."user_id" = $3 and "group_member"."status" = $4 and "group"."closed_at" is null)`
    )
    expect(queries[0]?.params).toEqual(["racha", "racha", "user_1", "active"])
  })
})
