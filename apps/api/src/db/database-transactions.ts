import { AsyncLocalStorage } from "node:async_hooks"
import type { ReadSnapshot } from "../kernel/read-snapshot.js"
import type {
  AfterCommit,
  TransactionRunner,
} from "../kernel/transaction-runner.js"
import type { Database } from "./database.js"

type TransactionArguments = Parameters<Database["transaction"]>
type Transaction = Parameters<TransactionArguments[0]>[0]
type TransactionConfig = TransactionArguments[1]

interface TransactionScope {
  readonly transaction: Transaction
  readonly effects: (() => void)[]
  isOver: boolean
}

/** Owns the database handed to the repositories, which follows the transaction in course. */
export class DatabaseTransactions
  implements TransactionRunner, ReadSnapshot, AfterCommit
{
  readonly database: Database
  private readonly scopes = new AsyncLocalStorage<TransactionScope>()

  constructor(private readonly pooled: Database) {
    this.database = new Proxy(pooled, {
      get: (_pooled, name) => readFrom(this.current(), name),
    })
  }

  run<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.runWith(undefined, work)
  }

  async inSnapshot<Result>(work: () => Promise<Result>): Promise<Result> {
    // It would be a savepoint, which keeps the isolation of the transaction.
    if (this.currentScope()) {
      throw new Error("A snapshot cannot start inside a transaction")
    }
    return this.runWith(
      { isolationLevel: "repeatable read", accessMode: "read only" },
      work
    )
  }

  private async runWith<Result>(
    config: TransactionConfig,
    work: () => Promise<Result>
  ): Promise<Result> {
    const effects: (() => void)[] = []
    const result = await this.database.transaction(async (transaction) => {
      const scope: TransactionScope = { transaction, effects, isOver: false }
      try {
        return await this.scopes.run(scope, work)
      } finally {
        scope.isOver = true
      }
    }, config)
    for (const effect of effects) this.afterCommit(effect)
    return result
  }

  afterCommit(effect: () => void): void {
    const scope = this.currentScope()
    if (scope) scope.effects.push(effect)
    else effect()
  }

  private current(): Database | Transaction {
    return this.currentScope()?.transaction ?? this.pooled
  }

  private currentScope(): TransactionScope | undefined {
    const scope = this.scopes.getStore()
    // Its connection may already be serving another request.
    if (scope?.isOver) throw new Error("The transaction is over")
    return scope
  }
}

function readFrom(db: Database | Transaction, name: string | symbol): unknown {
  const value: unknown = Reflect.get(db, name)
  return typeof value === "function" ? value.bind(db) : value
}
