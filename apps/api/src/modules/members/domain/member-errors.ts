import { DomainError } from "../../../kernel/domain-error.js"

export class OwnerIsProtectedError extends DomainError {
  readonly code = "owner_is_protected"
}

export class OnlyOwnerManagesAdminsError extends DomainError {
  readonly code = "only_owner_manages_admins"
}

export class AlreadyOwnsGroupError extends DomainError {
  readonly code = "already_owns_group"
}

export class MembersBusyError extends DomainError {
  readonly code = "members_busy"
}
