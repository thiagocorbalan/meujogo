import { DomainError } from "../../../kernel/domain-error.js"

export class NotAwaitingTiebreakError extends DomainError {
  readonly code = "not_awaiting_tiebreak"
}

export class RotationPendingError extends DomainError {
  readonly code = "rotation_pending"
}

export class RotationAlreadyAppliedError extends DomainError {
  readonly code = "rotation_already_applied"
}

export class QueueTeamMissingError extends DomainError {
  readonly code = "queue_team_missing"
}

export class WrongLeavingCountError extends DomainError {
  readonly code = "wrong_leaving_count"
  override readonly details: { readonly leavingCount: number }

  constructor(leavingCount: number) {
    super()
    this.details = { leavingCount }
  }
}

export class QueueTooShortError extends DomainError {
  readonly code = "queue_too_short"
}

export class TeamLimitReachedError extends DomainError {
  readonly code = "team_limit_reached"
}

/** By someone else, with another color. */
export class TeamAlreadyFormedError extends DomainError {
  readonly code = "team_already_formed"
}
