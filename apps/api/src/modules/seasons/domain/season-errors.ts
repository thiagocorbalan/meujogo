import { DomainError } from "../../../kernel/domain-error.js"

export class SeasonAlreadyClosedError extends DomainError {
  readonly code = "season_already_closed"
}

export class SessionInProgressError extends DomainError {
  readonly code = "session_in_progress"
}

export class SeasonWithoutSessionsError extends DomainError {
  readonly code = "season_without_sessions"
}

/** The turn to change the season took too long. */
export class SeasonsBusyError extends DomainError {
  readonly code = "seasons_busy"
}
