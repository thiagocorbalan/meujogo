export abstract class DomainError extends Error {
  abstract readonly code: string
}

export class UnauthenticatedError extends DomainError {
  readonly code = "unauthenticated"
}

export class SignInCodeRateLimitedError extends DomainError {
  readonly code = "sign_in_code_rate_limited"
}

export class InvalidEmailAddressError extends DomainError {
  readonly code = "invalid_email"
}
