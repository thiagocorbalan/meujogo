import { DomainError } from "../../../kernel/domain-error.js"

export class AccountNameRequiredError extends DomainError {
  readonly code = "account_name_required"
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
