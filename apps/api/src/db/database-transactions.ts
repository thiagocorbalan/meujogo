import { AsyncLocalStorage } from "node:async_hooks"
import type { TransactionRunner } from "../kernel/transaction-runner.js"
import type { Database } from "./database.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

interface TransactionScope {
  readonly transaction: Transaction
  isOver: boolean
}

/** Owns the database handed to the repositories, which follows the transaction in course. */
export class DatabaseTransactions implements TransactionRunner {
  readonly database: Database
  private readonly scopes = new AsyncLocalStorage<TransactionScope>()

  constructor(private readonly pooled: Database) {
    this.database = new Proxy(pooled, {
      get: (_pooled, name) => readFrom(this.current(), name),
    })
  }

  run<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.database.transaction(async (transaction) => {
      const scope: TransactionScope = { transaction, isOver: false }
      try {
        return await this.scopes.run(scope, work)
      } finally {
        scope.isOver = true
      }
    })
  }

  private current(): Database | Transaction {
    const scope = this.scopes.getStore()
    if (!scope) return this.pooled
    // Its connection may already be serving another request.
    if (scope.isOver) throw new Error("The transaction is over")
    return scope.transaction
  }
}

function readFrom(db: Database | Transaction, name: string | symbol): unknown {
  const value: unknown = Reflect.get(db, name)
  return typeof value === "function" ? value.bind(db) : value
}
