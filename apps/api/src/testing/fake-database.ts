import { drizzle } from "drizzle-orm/node-postgres"
import type { Pool } from "pg"
import { DATABASE_CASING, type Database } from "../db/database.js"
import * as schema from "../db/schema/index.js"

interface Query {
  text: string
  params: unknown[]
}

/** Answers each statement with the rows that the test chooses, or throws, and keeps what was asked. */
export function databaseAnswering(answer: (text: string) => unknown[][]): {
  db: Database
  queries: Query[]
} {
  const queries: Query[] = []
  // The statements of a transaction, such as `begin`, come as plain text.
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
