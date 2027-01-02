import { sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isDeadlock, isLockTimeout } from "../../../db/postgres-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { SeasonsBusyError } from "../domain/season-errors.js"

/** Limits the wait for a lock, and answers a longer one with `SeasonsBusyError`. */
export class SeasonTransactionRunner implements TransactionRunner {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly db: Database
  ) {}

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await this.transactions.run(async () => {
        // Whoever waits holds a connection that the other groups need.
        await this.db.execute(sql`set local lock_timeout = '1s'`)
        return work()
      })
    } catch (error) {
      if (isLockTimeout(error) || isDeadlock(error)) {
        throw new SeasonsBusyError()
      }
      throw error
    }
  }
}
