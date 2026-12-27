import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../testing/fake-database.js"
import { lockAccount, readGroupOwnership } from "./account-ownership.js"

const owning = (total: number, limit?: number) => (text: string) => {
  if (text.includes('from "group_member"')) return [[total]]
  return limit === undefined ? [] : [[limit]]
}

describe("lockAccount", () => {
  it.each([
    [[["user_1"]], true],
    [[], false],
  ])("holds the account and tells whether it exists", async (rows, exists) => {
    const { db, queries } = databaseAnswering(() => rows)

    await expect(lockAccount(db, "user_1", "no key update")).resolves.toBe(
      exists
    )
    expect(queries[0]?.text).toBe(
      `select "id" from "user" where "user"."id" = $1 for no key update`
    )
    expect(queries[0]?.params).toEqual(["user_1"])
  })
})

describe("readGroupOwnership (RN-175, RN-208)", () => {
  it("counts only the groups that the account owns and that are neither suspended nor closed", async () => {
    const { db, queries } = databaseAnswering(owning(1))

    await readGroupOwnership(db, "user_1")

    expect(queries[0]?.text).toBe(
      `select count(*) from "group_member" ` +
        `inner join "group" on "group"."id" = "group_member"."group_id" ` +
        `where ("group_member"."user_id" = $1 and "group_member"."role" = $2 ` +
        `and "group"."suspended_at" is null and "group"."closed_at" is null)`
    )
    expect(queries[0]?.params).toEqual(["user_1", "owner"])
  })

  it("allows one group to an account without a limit of its own", async () => {
    const { db } = databaseAnswering(owning(0))

    await expect(readGroupOwnership(db, "user_1")).resolves.toEqual({
      ownedGroups: 0,
      maxGroupsOwned: 1,
    })
  })

  it.each([0, 3])("uses the limit of the account: %i", async (limit) => {
    const { db, queries } = databaseAnswering(owning(1, limit))

    await expect(readGroupOwnership(db, "user_1")).resolves.toEqual({
      ownedGroups: 1,
      maxGroupsOwned: limit,
    })
    expect(queries[1]?.params).toEqual(["user_1"])
  })
})
