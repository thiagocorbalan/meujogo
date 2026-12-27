import { describe, expect, it } from "vitest"
import type { Database } from "../../../db/database.js"
import { DrizzleTotpAttemptLimiter } from "./drizzle-totp-attempt-limiter.js"
import { DrizzleUsedTotpCodes } from "./drizzle-used-totp-codes.js"

const NOW = 1_800_000_000_000

function databaseReturning(rows: { count: number }[]) {
  const inserted: Record<string, unknown>[] = []
  const deleted: unknown[] = []
  const chain = {
    values(row: Record<string, unknown>) {
      inserted.push(row)
      return chain
    },
    onConflictDoUpdate: () => chain,
    returning: async () => rows,
  }
  const db = {
    insert: () => chain,
    delete: () => ({ where: async (filter: unknown) => deleted.push(filter) }),
  } as unknown as Database
  return { db, inserted, deleted }
}

describe("DrizzleTotpAttemptLimiter", () => {
  it.each([
    [[{ count: 3 }], true],
    [[], false],
  ])("with the counted rows %o answers %s", async (rows, allowed) => {
    const { db, inserted } = databaseReturning(rows)

    const limiter = new DrizzleTotpAttemptLimiter(db, () => NOW)

    await expect(limiter.consume("user_1")).resolves.toBe(allowed)
    expect(inserted).toEqual([
      expect.objectContaining({
        key: "totp-attempts:user_1",
        lastRequest: NOW,
      }),
    ])
  })

  it("deletes the count of the account on reset", async () => {
    const { db, deleted } = databaseReturning([])

    await new DrizzleTotpAttemptLimiter(db).reset("user_1")

    expect(deleted).toHaveLength(1)
  })
})

describe("DrizzleUsedTotpCodes", () => {
  it.each([
    [[{ count: 1 }], true],
    [[], false],
  ])("with the counted rows %o answers %s", async (rows, claimed) => {
    const { db } = databaseReturning(rows)

    await expect(
      new DrizzleUsedTotpCodes(db).claim("user_1", "482913")
    ).resolves.toBe(claimed)
  })

  it("never stores the code itself", async () => {
    const { db, inserted } = databaseReturning([{ count: 1 }])

    await new DrizzleUsedTotpCodes(db).claim("user_1", "482913")

    expect(String(inserted[0]?.key)).toMatch(/^totp-used:[0-9a-f]{64}$/)
    expect(inserted[0]?.key).not.toContain("482913")
  })
})
