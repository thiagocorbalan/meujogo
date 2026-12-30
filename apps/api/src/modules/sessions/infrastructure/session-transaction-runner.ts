import { sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import { isDeadlock, isLockTimeout } from "../../../db/postgres-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { SessionBusyError } from "../domain/session-errors.js"

/** Limits the wait for a lock, and answers a longer one with `SessionBusyError`. */
export class SessionTransactionRunner implements TransactionRunner {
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
        throw new SessionBusyError()
      }
      throw error
    }
  }
}
