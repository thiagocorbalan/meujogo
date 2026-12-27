import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { Database } from "../../../db/database.js"
import { DrizzlePlatformAccountsLock } from "./drizzle-platform-accounts.js"

describe("DrizzlePlatformAccountsLock", () => {
  it("locks the accounts before the promotion reads them", async () => {
    const steps: string[] = []
    const transaction = {
      execute: async (query: SQL) =>
        void steps.push(new PgDialect().sqlToQuery(query).sql),
    }
    const db = {
      transaction: (run: (tx: unknown) => Promise<unknown>) => run(transaction),
    } as unknown as Database

    const result = await new DrizzlePlatformAccountsLock(db).exclusively(
      async () => {
        steps.push("run")
        return "done"
      }
    )

    expect(result).toBe("done")
    expect(steps).toEqual([
      'lock table "user" in share row exclusive mode',
      "run",
    ])
  })
})
