import { createHash } from "node:crypto"
import { drizzle } from "drizzle-orm/node-postgres"
import type { Client } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { DrizzleTotpAttemptLimiter } from "./drizzle-totp-attempt-limiter.js"
import { DrizzleUsedTotpCodes } from "./drizzle-used-totp-codes.js"

const NOW = 1_800_000_000_000
const COUNTED = [[1]]
const REFUSED: number[][] = []

function databaseAnswering(rows: number[][]) {
  const statements: { sql: string; params: unknown[] }[] = []
  const client = {
    async query({ text }: { text: string }, params: unknown[]) {
      statements.push({ sql: text, params })
      return { rows }
    },
  } as unknown as Client
  const db = drizzle({ client, schema, casing: DATABASE_CASING })
  return { db, statements }
}

/** The row to insert, and then the update allowed only on an old or unspent row. */
function countingParams(key: string, windowSeconds: number, max: number) {
  const windowStart = NOW - windowSeconds * 1000
  return [expect.any(String), key, 1, NOW, windowStart, NOW, windowStart, max]
}

const GUARDED_UPDATE =
  /on conflict \("key"\) do update set .* where \("rate_limit"\."last_request" <= \$7 or "rate_limit"\."count" < \$8\)/

describe("DrizzleTotpAttemptLimiter", () => {
  it.each([
    [COUNTED, true],
    [REFUSED, false],
  ])("with the counted rows %o answers %s", async (rows, allowed) => {
    const { db } = databaseAnswering(rows)

    await expect(
      new DrizzleTotpAttemptLimiter(db).consume("user_1")
    ).resolves.toBe(allowed)
  })

  it("counts up to 10 attempts of the account in 15 minutes", async () => {
    const { db, statements } = databaseAnswering(COUNTED)

    await new DrizzleTotpAttemptLimiter(db, () => NOW).consume("user_1")

    expect(statements).toHaveLength(1)
    expect(statements[0]?.sql).toMatch(GUARDED_UPDATE)
    expect(statements[0]?.params).toEqual(
      countingParams("totp-attempts:user_1", 900, 10)
    )
  })

  it("resets the same row it counts, and no other", async () => {
    const { db, statements } = databaseAnswering([])

    await new DrizzleTotpAttemptLimiter(db).reset("user_1")

    expect(statements).toEqual([
      {
        sql: 'delete from "rate_limit" where "rate_limit"."key" = $1',
        params: ["totp-attempts:user_1"],
      },
    ])
  })
})

describe("DrizzleUsedTotpCodes", () => {
  it.each([
    [COUNTED, true],
    [REFUSED, false],
  ])("with the counted rows %o answers %s", async (rows, claimed) => {
    const { db } = databaseAnswering(rows)

    await expect(
      new DrizzleUsedTotpCodes(db).claim("user_1", "482913")
    ).resolves.toBe(claimed)
  })

  it("claims a code once in 90 seconds, storing only its hash", async () => {
    const { db, statements } = databaseAnswering(COUNTED)

    await new DrizzleUsedTotpCodes(db, () => NOW).claim("user_1", "482913")

    const digest = createHash("sha256").update("user_1:482913").digest("hex")
    expect(statements[0]?.sql).toMatch(GUARDED_UPDATE)
    expect(statements[0]?.params).toEqual(
      countingParams(`totp-used:${digest}`, 90, 1)
    )
  })
})
