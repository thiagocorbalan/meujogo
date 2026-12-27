import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { NotFoundError } from "../../../kernel/domain-error.js"

export interface AuthSession {
  readonly user: AuthenticatedUser
  readonly signedInAt: Date
  readonly totpVerifiedAt: Date | null
}

/** Anyone else gets the error of a route that does not exist. */
export function requireSuperadmin(session: AuthSession | null): AuthSession {
  if (session?.user.platformRole !== "superadmin") throw new NotFoundError()
  return session
}
