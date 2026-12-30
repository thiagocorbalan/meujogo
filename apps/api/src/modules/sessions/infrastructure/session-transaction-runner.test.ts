import { DrizzleQueryError } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { DatabaseTransactions } from "../../../db/database-transactions.js"
import {
  SESSION_IN_PROGRESS_KEY,
  SESSION_START_KEY,
} from "../../../db/schema/index.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import {
  SessionAlreadyExistsError,
  SessionBusyError,
  SessionInProgressError,
} from "../domain/session-errors.js"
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

function refusedBy(code: string, constraint?: string) {
  const driverError = Object.assign(new Error("refused"), { code, constraint })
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

  it.each([
    ["55P03", undefined, SessionBusyError],
    ["40P01", undefined, SessionBusyError],
    ["23505", SESSION_START_KEY, SessionAlreadyExistsError],
    ["23505", SESSION_IN_PROGRESS_KEY, SessionInProgressError],
  ])("takes the failure %s of %s for %o", async (code, key, expected) => {
    const { error, last } = await failureOf(refusedBy(code, key))

    expect(error).toBeInstanceOf(expected)
    expect(last).toBe("rollback")
  })

  it.each([
    refusedBy("23505", "another_idx"),
    refusedBy("23503"),
    new Error("refused"),
  ])("lets %o through", async (reason) => {
    const { error, last } = await failureOf(reason)

    expect(error).toBe(reason)
    expect(last).toBe("rollback")
  })
})
