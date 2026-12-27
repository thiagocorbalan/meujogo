import { ForbiddenError, NotFoundError } from "./domain-error.js"
import { hasMinimumRole, type GroupRole } from "./group-role.js"

/** For the role read again under the lock, which may have changed since the guard. */
export function requireAdmin(role: GroupRole | null): GroupRole {
  if (!role) throw new NotFoundError()
  if (!hasMinimumRole(role, "admin")) throw new ForbiddenError()
  return role
}
