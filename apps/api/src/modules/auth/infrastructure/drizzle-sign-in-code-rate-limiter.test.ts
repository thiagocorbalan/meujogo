import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { Database } from "../../../db/database.js"
import { EmailAddress } from "../domain/email-address.js"
import { DrizzleSignInCodeRateLimiter } from "./drizzle-sign-in-code-rate-limiter.js"

const NOW = 1_800_000_000_000
const RULE = { window: 600, max: 5 }

function databaseReturning(rows: { count: number }[]) {
  const inserted: Record<string, unknown>[] = []
  const chain = {
    values(row: Record<string, unknown>) {
      inserted.push(row)
      return chain
    },
    onConflictDoUpdate: () => chain,
    returning: async () => rows,
  }
  const db = { insert: () => chain } as unknown as Database
  return { db, inserted }
}

function limiterOver(db: Database) {
  return new DrizzleSignInCodeRateLimiter(db, RULE, () => NOW)
}

describe("DrizzleSignInCodeRateLimiter", () => {
  it("allows the code when the row was counted", async () => {
    const { db } = databaseReturning([{ count: 2 }])

    await expect(
      limiterOver(db).consume(EmailAddress.parse("thiago@example.com"))
    ).resolves.toBe(true)
  })

  it("refuses the code when the full row was left untouched", async () => {
    const { db } = databaseReturning([])

    await expect(
      limiterOver(db).consume(EmailAddress.parse("thiago@example.com"))
    ).resolves.toBe(false)
  })

  it("keys the row by a hash of the address, never the address itself", async () => {
    const { db, inserted } = databaseReturning([{ count: 1 }])

    await limiterOver(db).consume(EmailAddress.parse("thiago@example.com"))

    const digest = createHash("sha256")
      .update("thiago@example.com")
      .digest("hex")
    expect(inserted[0]).toMatchObject({
      key: `otp-email:${digest}`,
      count: 1,
      lastRequest: NOW,
    })
    expect(JSON.stringify(inserted)).not.toContain("thiago@example.com")
  })
})
