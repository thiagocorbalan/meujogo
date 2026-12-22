import type { NodePgDatabase } from "drizzle-orm/node-postgres"
import type * as schema from "./schema/index.js"

export const DATABASE = Symbol("DATABASE")
export const DATABASE_POOL = Symbol("DATABASE_POOL")

export const DATABASE_CASING = "snake_case"

export type Database = NodePgDatabase<typeof schema>
