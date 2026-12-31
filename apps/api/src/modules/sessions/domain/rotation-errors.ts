import { DomainError } from "../../../kernel/domain-error.js"

export class NotAwaitingTiebreakError extends DomainError {
  readonly code = "not_awaiting_tiebreak"
}

/** Someone else went back to the match and ended it again. */
export class MatchEndChangedError extends DomainError {
  readonly code = "match_end_changed"
}

/** It was already over when a correction asked again who stays. */
export class MatchCannotReopenError extends DomainError {
  readonly code = "match_cannot_reopen"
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

/** Someone else chose the team that receives the queue. */
export class QueueTeamChangedError extends DomainError {
  readonly code = "queue_team_changed"
}

/** The queue is not the one that the person saw. */
export class EnteringPlayersChangedError extends DomainError {
  readonly code = "entering_players_changed"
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

/** By someone else, with another color or other players. */
export class TeamAlreadyFormedError extends DomainError {
  readonly code = "team_already_formed"
}
