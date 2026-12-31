import { Logger, type Provider } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import type { Env } from "../config/env.js"
import { READ_SNAPSHOT } from "../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "../kernel/transaction-runner.js"
import { DatabaseTransactions } from "./database-transactions.js"
import {
  DATABASE,
  DATABASE_CASING,
  DATABASE_POOL,
  type Database,
} from "./database.js"
import * as schema from "./schema/index.js"

const CONNECTION_TIMEOUT_MS = 5000

export function createPool(connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  })
  const logger = new Logger("Database")
  // The driver message can carry connection details, so only the code is logged.
  const logFailure = (error: Error & { code?: string }) => {
    logger.warn(`Database client failed (${error.code ?? "unknown"})`)
  }
  // Without a listener, a connection dropped by the server crashes the process.
  // The pool only listens to the idle ones; one in use also fails its own query.
  pool.on("error", logFailure)
  pool.on("acquire", (client) => client.on("error", logFailure))
  pool.on("release", (_error, client) => client.off("error", logFailure))
  return pool
}

export const databaseProviders: Provider[] = [
  {
    provide: DATABASE_POOL,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      createPool(config.get("DATABASE_URL", { infer: true })),
  },
  {
    provide: DatabaseTransactions,
    inject: [DATABASE_POOL],
    useFactory: (pool: Pool) =>
      new DatabaseTransactions(
        drizzle({ client: pool, schema, casing: DATABASE_CASING })
      ),
  },
  {
    provide: DATABASE,
    inject: [DatabaseTransactions],
    useFactory: ({ database }: DatabaseTransactions): Database => database,
  },
  { provide: TRANSACTION_RUNNER, useExisting: DatabaseTransactions },
  { provide: READ_SNAPSHOT, useExisting: DatabaseTransactions },
  { provide: AFTER_COMMIT, useExisting: DatabaseTransactions },
]
