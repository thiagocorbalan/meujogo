export abstract class DomainError extends Error {
  abstract readonly code: string
  readonly details?: Readonly<Record<string, unknown>>
}

export class UnauthenticatedError extends DomainError {
  readonly code = "unauthenticated"
}

export class ForbiddenError extends DomainError {
  readonly code = "forbidden"
}

export class NotFoundError extends DomainError {
  readonly code = "not_found"
}

export class ReauthRequiredError extends DomainError {
  readonly code = "reauth_required"
}
