import { DomainError } from "../../../kernel/domain-error.js"

export class SessionSameDayError extends DomainError {
  readonly code = "session_same_day"
  override readonly details: { readonly startsAt: string }

  constructor(existingStart: Date) {
    super()
    this.details = { startsAt: existingStart.toISOString() }
  }
}

export class SessionAlreadyExistsError extends DomainError {
  readonly code = "session_already_exists"
}

export class SessionInProgressError extends DomainError {
  readonly code = "session_in_progress"
}

export class SessionAlreadyStartedError extends DomainError {
  readonly code = "session_already_started"
}

export class InvalidTransitionError extends DomainError {
  readonly code = "invalid_transition"
}

export class SessionBusyError extends DomainError {
  readonly code = "session_busy"
}
