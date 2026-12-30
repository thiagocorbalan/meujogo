import { DomainError } from "../../../kernel/domain-error.js"
import type { GroupRef } from "./account-deletion.js"

export class OwnerMustTransferGroupError extends DomainError {
  readonly code = "owner_must_transfer_group"
  override readonly details: { readonly groups: readonly GroupRef[] }

  constructor(groups: readonly GroupRef[]) {
    super()
    this.details = { groups }
  }
}

/** Also for who is no longer superadmin but still signs lines of the admin log. */
export class SuperadminIsProtectedError extends DomainError {
  readonly code = "superadmin_is_protected"
}

/** Says nothing of what changed: it may be the account of another person. */
export class AccountDeletionChangedError extends DomainError {
  readonly code = "account_deletion_changed"
}

export class AccountInGameError extends DomainError {
  readonly code = "session_in_progress"
}

export class AccountBusyError extends DomainError {
  readonly code = "account_busy"
}
