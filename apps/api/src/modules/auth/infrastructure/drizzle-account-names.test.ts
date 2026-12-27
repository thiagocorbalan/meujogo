import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { describe, expect, it } from "vitest"
import { DATABASE_CASING } from "../../../db/database.js"
import * as schema from "../../../db/schema/index.js"
import { DrizzleAccountNames } from "./drizzle-account-names.js"

function namesAnswering(rows: unknown[][]) {
  const statements: { text: string; params: unknown[] }[] = []
  const client = {
    async query({ text }: { text: string }, params: unknown[] = []) {
      statements.push({ text, params })
      return { rows }
    },
  } as unknown as Pool
  const db = drizzle({ client, schema, casing: DATABASE_CASING })
  return { names: new DrizzleAccountNames(db), statements }
}

describe("DrizzleAccountNames", () => {
  it("changes only the name, and only of the account", async () => {
    const { names, statements } = namesAnswering([["user_1"]])

    await expect(names.rename("user_1", "Guga")).resolves.toBe(true)

    expect(statements).toHaveLength(1)
    expect(statements[0]?.text).toBe(
      `update "user" set "name" = $1, "updated_at" = $2 where "user"."id" = $3 returning "id"`
    )
    expect(statements[0]?.params).toEqual([
      "Guga",
      expect.any(String),
      "user_1",
    ])
  })

  it("tells when the account does not exist", async () => {
    const { names } = namesAnswering([])

    await expect(names.rename("user_1", "Guga")).resolves.toBe(false)
  })
})
