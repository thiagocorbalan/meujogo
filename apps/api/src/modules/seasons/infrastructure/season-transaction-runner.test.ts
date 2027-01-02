import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { DatabaseTransactions } from "../../../db/database-transactions.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { SeasonsBusyError } from "../domain/season-errors.js"
import { SeasonTransactionRunner } from "./season-transaction-runner.js"

function setUp() {
  const { db, queries } = databaseAnswering(() => [])
  const transactions = new DatabaseTransactions(db)
  return {
    runner: new SeasonTransactionRunner(transactions, transactions.database),
    texts: () => queries.map(({ text }) => text),
  }
}

function refusedBy(code: string) {
  const driverError = Object.assign(new Error("refused"), { code })
  return new DrizzleQueryError("select 1", [], driverError)
}

describe("SeasonTransactionRunner", () => {
  it("limits the wait before the work, in the same transaction", async () => {
    const { runner, texts } = setUp()

    await expect(runner.run(async () => texts().length)).resolves.toBe(2)
    expect(texts()).toEqual([
      "begin",
      "set local lock_timeout = '1s'",
      "commit",
    ])
  })

  it.each(["55P03", "40P01"])("takes %s for a busy season", async (code) => {
    const { runner, texts } = setUp()

    await expect(
      runner.run(() => Promise.reject(refusedBy(code)))
    ).rejects.toThrow(SeasonsBusyError)
    expect(texts().at(-1)).toBe("rollback")
  })

  it("lets the other failures through", async () => {
    const reason = refusedBy("23505")

    await expect(setUp().runner.run(() => Promise.reject(reason))).rejects.toBe(
      reason
    )
  })
})
