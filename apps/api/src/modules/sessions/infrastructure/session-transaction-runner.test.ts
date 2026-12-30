import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { DatabaseTransactions } from "../../../db/database-transactions.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { SessionBusyError } from "../domain/session-errors.js"
import { SessionTransactionRunner } from "./session-transaction-runner.js"

function setUp() {
  const { db, queries } = databaseAnswering(() => [])
  const transactions = new DatabaseTransactions(db)
  const runner = new SessionTransactionRunner(
    transactions,
    transactions.database
  )
  return { runner, texts: () => queries.map(({ text }) => text) }
}

async function failureOf(reason: unknown) {
  const { runner, texts } = setUp()
  const error: unknown = await runner
    .run(() => Promise.reject(reason))
    .catch((caught: unknown) => caught)
  return { error, last: texts().at(-1) }
}

function refusedBy(code: string) {
  const driverError = Object.assign(new Error("refused"), { code })
  return new DrizzleQueryError("insert into x", [], driverError)
}

describe("SessionTransactionRunner", () => {
  it("limits the wait before the work, in the same transaction", async () => {
    const { runner, texts } = setUp()

    await expect(
      runner.run(async () => {
        expect(texts()).toEqual(["begin", "set local lock_timeout = '1s'"])
        return "done"
      })
    ).resolves.toBe("done")
    expect(texts().at(-1)).toBe("commit")
  })

  it.each(["55P03", "40P01"])("takes %s for a busy session", async (code) => {
    const { error, last } = await failureOf(refusedBy(code))

    expect(error).toBeInstanceOf(SessionBusyError)
    expect(last).toBe("rollback")
  })

  it.each([refusedBy("23505"), refusedBy("23503"), new Error("refused")])(
    "lets %o through",
    async (reason) => {
      const { error, last } = await failureOf(reason)

      expect(error).toBe(reason)
      expect(last).toBe("rollback")
    }
  )
})
