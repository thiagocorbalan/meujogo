import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { DATABASE_CASING } from "../db/database.js"
import { DatabaseTransactions } from "../db/database-transactions.js"
import * as schema from "../db/schema/index.js"

type Query = string | { text: string }

/** Logs `<connection>: <statement>`; the pool itself is connection 0. */
export class FakePool {
  readonly log: string[] = []
  readonly params: unknown[] = []
  readonly released: number[] = []
  /** The start of the statement that the database refuses. */
  failOn: string | null = null
  private connections = 0

  async query(input: Query, params?: unknown[]) {
    return this.run(0, input, params)
  }

  async connect() {
    const id = ++this.connections
    return {
      query: async (input: Query, params?: unknown[]) =>
        this.run(id, input, params),
      release: () => this.released.push(id),
    }
  }

  private async run(id: number, input: Query, params: unknown[] = []) {
    const text = typeof input === "string" ? input : input.text
    this.log.push(`${String(id)}: ${text}`)
    this.params.push(...params)
    // Gives the other requests the chance to get in between.
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (this.failOn !== null && text.startsWith(this.failOn)) {
      throw new Error("refused")
    }
    return { rows: [] }
  }
}

export function transactionsOver(pool: FakePool): DatabaseTransactions {
  return new DatabaseTransactions(
    drizzle({
      client: pool as unknown as Pool,
      schema,
      casing: DATABASE_CASING,
    })
  )
}
