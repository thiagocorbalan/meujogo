import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { DATABASE_CASING, type Database } from "../db/database.js"
import * as schema from "../db/schema/index.js"

interface RecordedQuery {
  readonly text: string
  readonly params: unknown[]
}

/** Records every statement; the answer gives the rows as arrays, or throws. */
export function recordingDatabase(answer: (text: string) => unknown[][]): {
  db: Database
  queries: RecordedQuery[]
} {
  const queries: RecordedQuery[] = []
  const query = async (
    input: string | { text: string },
    params: unknown[] = []
  ) => {
    const text = typeof input === "string" ? input : input.text
    queries.push({ text, params })
    return { rows: answer(text) }
  }
  const db = drizzle({
    client: { query } as unknown as Pool,
    schema,
    casing: DATABASE_CASING,
  })
  return { db, queries }
}
