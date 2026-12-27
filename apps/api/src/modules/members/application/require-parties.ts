import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { Membership } from "../domain/member.js"
import type { MembersInAction } from "./ports/member-repository.js"

/** The guard read the role before the lock, and it may have changed since. */
export function requireParties(
  { actor, target }: Pick<MembersInAction, "actor" | "target">,
  minimumRole: GroupRole
): { actor: Membership; target: Membership } {
  if (!actor) throw new NotFoundError()
  if (!hasMinimumRole(actor.role, minimumRole)) throw new ForbiddenError()
  if (!target) throw new NotFoundError()
  return { actor, target }
}
