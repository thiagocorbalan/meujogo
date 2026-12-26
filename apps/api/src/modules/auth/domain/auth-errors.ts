import { DomainError } from "../../../kernel/domain-error.js"

export class SignInCodeRateLimitedError extends DomainError {
  readonly code = "sign_in_code_rate_limited"
}

export class InvalidEmailAddressError extends DomainError {
  readonly code = "invalid_email"
}
