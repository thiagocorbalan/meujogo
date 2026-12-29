import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { HttpStatus } from "@nestjs/common"
import { APIError } from "better-auth/api"
import type { Database } from "../../../../db/database.js"
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from "../../../../db/postgres-error.js"
import * as schema from "../../../../db/schema/index.js"
import { apiErrorForStatus } from "../../../../http-error.js"

type CreateAdapter = ReturnType<typeof drizzleAdapter>
type Adapter = ReturnType<CreateAdapter>

export function authDatabase(db: Database): CreateAdapter {
  return withPostgresRefusals(drizzleAdapter(db, { provider: "pg", schema }))
}

/**
 * Better Auth reads before it inserts, so the database has the last word on two
 * enrollments at once and on an account deleted in between.
 */
export function withPostgresRefusals(
  createAdapter: CreateAdapter
): CreateAdapter {
  return (options) => {
    const adapter = createAdapter(options)
    const create: Adapter["create"] = async (input) => {
      try {
        return await adapter.create(input)
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw new APIError(
            "UNAUTHORIZED",
            apiErrorForStatus(HttpStatus.UNAUTHORIZED)
          )
        }
        if (input.model === "twoFactor" && isUniqueViolation(error)) {
          throw new APIError("CONFLICT", apiErrorForStatus(HttpStatus.CONFLICT))
        }
        throw error
      }
    }
    return { ...adapter, create }
  }
}
