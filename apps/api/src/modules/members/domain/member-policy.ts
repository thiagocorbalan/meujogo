import { ForbiddenError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import {
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "./member-errors.js"
import type { AssignableRole } from "./member.js"

export function requireManageable(actor: GroupRole, target: GroupRole): void {
  if (!hasMinimumRole(actor, "admin")) throw new ForbiddenError()
  if (target === "owner") throw new OwnerIsProtectedError()
  if (target === "admin") requireOwnerForAdmins(actor)
}

export function requireAssignableRole(
  actor: GroupRole,
  target: GroupRole,
  role: AssignableRole
): void {
  requireManageable(actor, target)
  if (role === "admin") requireOwnerForAdmins(actor)
}

function requireOwnerForAdmins(actor: GroupRole): void {
  if (actor !== "owner") throw new OnlyOwnerManagesAdminsError()
}
