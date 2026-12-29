import { sql } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { FakePool, transactionsOver } from "../testing/fake-pool.js"
import type { Database } from "./database.js"
import * as schema from "./schema/index.js"

function setUp() {
  const pool = new FakePool()
  const transactions = transactionsOver(pool)
  return { pool, transactions, db: transactions.database }
}

const say = (db: Pick<Database, "execute">, text: string) =>
  db.execute(sql.raw(text))

const pause = () => new Promise((resolve) => setTimeout(resolve, 1))

describe("DatabaseTransactions", () => {
  it("leaves the queries outside a transaction in the pool", async () => {
    const { pool, db } = setUp()

    await say(db, "alone")
    await db.transaction((tx) => say(tx, "own"))

    expect(pool.log).toEqual(["0: alone", "1: begin", "1: own", "1: commit"])
  })

  it("takes to the transaction who only knows the database", async () => {
    const { pool, transactions, db } = setUp()

    const result = await transactions.run(async () => {
      await say(db, "first")
      await pause()
      await db.select().from(schema.user)
      return "done"
    })
    await say(db, "after")

    expect(result).toBe("done")
    expect(pool.log).toEqual([
      "1: begin",
      "1: first",
      expect.stringMatching(/^1: select .* from "user"$/),
      "1: commit",
      "0: after",
    ])
    expect(pool.released).toEqual([1])
  })

  it("undoes everything when the work fails", async () => {
    const { pool, transactions, db } = setUp()
    const failure = new Error("refused")

    await expect(
      transactions.run(async () => {
        await say(db, "first")
        throw failure
      })
    ).rejects.toBe(failure)

    expect(pool.log).toEqual(["1: begin", "1: first", "1: rollback"])
  })

  it("nests the transaction that a repository opens", async () => {
    const { pool, transactions, db } = setUp()
    pool.failOn = "fail"

    await transactions.run(async () => {
      await db.transaction((tx) => say(tx, "inner"))
      await db
        .transaction((tx) => say(tx, "fail"))
        .catch(() => say(db, "recovered"))
    })

    expect(pool.log).toEqual([
      "1: begin",
      "1: savepoint sp1",
      "1: inner",
      "1: release savepoint sp1",
      "1: savepoint sp1",
      "1: fail",
      "1: rollback to savepoint sp1",
      "1: recovered",
      "1: commit",
    ])
  })

  it("keeps two transactions at the same time apart", async () => {
    const { pool, transactions, db } = setUp()
    const work = (name: string) => () =>
      say(db, `${name} 1`)
        .then(pause)
        .then(() => say(db, `${name} 2`))

    await Promise.all([
      transactions.run(work("a")),
      transactions.run(work("b")),
      work("outside")(),
    ])

    const of = (id: number) =>
      pool.log.filter((line) => line.startsWith(`${String(id)}: `))
    expect(of(1)).toEqual(["1: begin", "1: a 1", "1: a 2", "1: commit"])
    expect(of(2)).toEqual(["2: begin", "2: b 1", "2: b 2", "2: commit"])
    expect(of(0)).toEqual(["0: outside 1", "0: outside 2"])
  })

  it("refuses work left behind after the transaction is over", async () => {
    const { pool, transactions, db } = setUp()
    let late: Promise<unknown> = Promise.resolve()

    await transactions.run(async () => {
      late = expect(pause().then(() => say(db, "late"))).rejects.toThrow(
        "transaction is over"
      )
    })

    await late
    expect(pool.log).toEqual(["1: begin", "1: commit"])
  })
})
