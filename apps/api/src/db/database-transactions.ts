import { AsyncLocalStorage } from "node:async_hooks"
import type {
  AfterCommit,
  TransactionRunner,
} from "../kernel/transaction-runner.js"
import type { Database } from "./database.js"

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]

interface TransactionScope {
  readonly transaction: Transaction
  readonly effects: (() => void)[]
  isOver: boolean
}

/** Owns the database handed to the repositories, which follows the transaction in course. */
export class DatabaseTransactions implements TransactionRunner, AfterCommit {
  readonly database: Database
  private readonly scopes = new AsyncLocalStorage<TransactionScope>()

  constructor(private readonly pooled: Database) {
    this.database = new Proxy(pooled, {
      get: (_pooled, name) => readFrom(this.current(), name),
    })
  }

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    const effects: (() => void)[] = []
    const result = await this.database.transaction(async (transaction) => {
      const scope: TransactionScope = { transaction, effects, isOver: false }
      try {
        return await this.scopes.run(scope, work)
      } finally {
        scope.isOver = true
      }
    })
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
