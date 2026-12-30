import { sql } from "drizzle-orm"
import type { Database } from "../../../db/database.js"
import {
  isDeadlock,
  isLockTimeout,
  isUniqueViolation,
} from "../../../db/postgres-error.js"
import {
  SESSION_IN_PROGRESS_KEY,
  SESSION_START_KEY,
} from "../../../db/schema/index.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  SessionAlreadyExistsError,
  SessionBusyError,
  SessionInProgressError,
} from "../domain/session-errors.js"

/** Limits the wait for a lock, and answers what the database refuses with the errors of the domain. */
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
      throwDomainError(error)
      throw error
    }
  }
}

function throwDomainError(error: unknown): void {
  if (isLockTimeout(error) || isDeadlock(error)) throw new SessionBusyError()
  if (isUniqueViolation(error, SESSION_START_KEY)) {
    throw new SessionAlreadyExistsError()
  }
  if (isUniqueViolation(error, SESSION_IN_PROGRESS_KEY)) {
    throw new SessionInProgressError()
  }
}
