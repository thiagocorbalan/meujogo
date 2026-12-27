import { DomainError } from "./domain-error.js"

export class AccountNameRequiredError extends DomainError {
  readonly code = "account_name_required"
}
