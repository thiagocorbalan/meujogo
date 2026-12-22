import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { betterAuth } from "better-auth"
import { drizzle } from "drizzle-orm/node-postgres"
import { DATABASE_CASING, type Database } from "../db/database.js"
import * as schema from "../db/schema/index.js"

export function createAuth(db: Database) {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
  })
}

// The Better Auth CLI reads this instance only to derive the schema, so it never needs a connection.
export const auth = createAuth(
  drizzle.mock({ schema, casing: DATABASE_CASING })
)
