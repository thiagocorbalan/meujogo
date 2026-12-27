import { DomainError } from "../../../kernel/domain-error.js"

export { AccountNameRequiredError } from "../../../kernel/account-name-required.error.js"

export class GroupLimitReachedError extends DomainError {
  readonly code = "group_limit_reached"
}

export class GroupsBusyError extends DomainError {
  readonly code = "groups_busy"
}

/** Answers like a malformed id, so that nobody learns that the group exists. */
export class RequestIdRefusedError extends DomainError {
  readonly code = "validation_failed"
  override readonly details: {
    readonly fields: { readonly requestId: readonly string[] }
  }

  constructor(text: string) {
    super()
    this.details = { fields: { requestId: [text] } }
  }
}
