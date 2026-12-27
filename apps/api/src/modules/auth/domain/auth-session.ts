import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { NotFoundError } from "../../../kernel/domain-error.js"

export interface AuthSession {
  readonly user: AuthenticatedUser
  readonly signedInAt: Date
  readonly totpVerifiedAt: Date | null
}

export function isSuperadmin(
  session: AuthSession | null
): session is AuthSession {
  return session?.user.platformRole === "superadmin"
}

/** Anyone else gets the error of a route that does not exist. */
export function requireSuperadmin(session: AuthSession | null): AuthSession {
  if (!isSuperadmin(session)) throw new NotFoundError()
  return session
}
