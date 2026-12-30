import { describe, expect, it } from "vitest"
import type { SessionChange } from "../../../kernel/live-updates.js"
import { FakePool, transactionsOver } from "../../../testing/fake-pool.js"
import { AfterCommitLiveUpdates } from "./after-commit-live-updates.js"

const CHANGE: SessionChange = {
  groupId: "group_1",
  sessionId: "tonight",
  changes: ["match"],
}

function setUp(publish: () => void = () => {}) {
  const pool = new FakePool()
  const transactions = transactionsOver(pool)
  const failures: unknown[] = []
  const updates = new AfterCommitLiveUpdates(
    transactions,
    {
      publish: () => {
        pool.log.push("published")
        publish()
      },
    },
    (error) => failures.push(error)
  )
  return { pool, transactions, updates, failures }
}

describe("AfterCommitLiveUpdates", () => {
  it("waits for the transaction of another module, around the one of who publishes", async () => {
    const { pool, transactions, updates } = setUp()

    await transactions.run(async () => {
      await transactions.run(async () => {})
      updates.publish(CHANGE)
    })

    expect(pool.log.slice(-2)).toEqual(["1: commit", "published"])
  })

  it("publishes nothing when that transaction fails", async () => {
    const { pool, transactions, updates } = setUp()

    await transactions
      .run(async () => {
        updates.publish(CHANGE)
        throw new Error("refused")
      })
      .catch(() => {})

    expect(pool.log).not.toContain("published")
  })

  it("does not fail who publishes, inside or outside a transaction", async () => {
    const failure = new Error("hub down")
    const { transactions, updates, failures } = setUp(() => {
      throw failure
    })

    updates.publish(CHANGE)
    const result = await transactions.run(async () => {
      updates.publish(CHANGE)
      return "saved"
    })

    expect(result).toBe("saved")
    expect(failures).toEqual([failure, failure])
  })

  it("does not fail who publishes after the transaction is over", async () => {
    const { transactions, updates, failures } = setUp()
    let late = Promise.resolve()

    await transactions.run(async () => {
      late = new Promise<void>((resolve) => setTimeout(resolve, 5)).then(() =>
        updates.publish(CHANGE)
      )
    })
    await late

    expect(failures).toHaveLength(1)
  })
})
