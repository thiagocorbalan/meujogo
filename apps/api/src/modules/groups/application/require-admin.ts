import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"

/** The guard read the role before the lock, and it may have changed since. */
export function requireAdmin(role: GroupRole | null): GroupRole {
  if (!role) throw new NotFoundError()
  if (!hasMinimumRole(role, "admin")) throw new ForbiddenError()
  return role
}
