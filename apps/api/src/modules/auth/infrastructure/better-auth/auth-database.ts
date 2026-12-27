import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { HttpStatus } from "@nestjs/common"
import { APIError } from "better-auth/api"
import type { Database } from "../../../../db/database.js"
import { isUniqueViolation } from "../../../../db/postgres-error.js"
import * as schema from "../../../../db/schema/index.js"
import { apiErrorForStatus } from "../../../../http-error.js"

type CreateAdapter = ReturnType<typeof drizzleAdapter>
type Adapter = ReturnType<CreateAdapter>

export function authDatabase(db: Database): CreateAdapter {
  return withSingleAuthenticator(drizzleAdapter(db, { provider: "pg", schema }))
}

/** The plugin reads before it inserts, so of two enrollments at once the database refuses one. */
export function withSingleAuthenticator(
  createAdapter: CreateAdapter
): CreateAdapter {
  return (options) => {
    const adapter = createAdapter(options)
    const create: Adapter["create"] = async (input) => {
      try {
        return await adapter.create(input)
      } catch (error) {
        if (input.model !== "twoFactor" || !isUniqueViolation(error)) {
          throw error
        }
        throw new APIError("CONFLICT", apiErrorForStatus(HttpStatus.CONFLICT))
      }
    }
    return { ...adapter, create }
  }
}
