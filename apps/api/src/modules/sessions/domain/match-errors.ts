import { DomainError } from "../../../kernel/domain-error.js"

export class MatchInProgressError extends DomainError {
  readonly code = "match_in_progress"
}

export class MatchLimitReachedError extends DomainError {
  readonly code = "match_limit_reached"
}

export class SameTeamError extends DomainError {
  readonly code = "same_team"
}

export class EmptyTeamError extends DomainError {
  readonly code = "empty_team"
  override readonly details: { readonly teamName: string }

  constructor(teamName: string) {
    super()
    this.details = { teamName }
  }
}

export class MatchNotRunningError extends DomainError {
  readonly code = "match_not_running"
}

export class OnlyAdminBeforeTimeError extends DomainError {
  readonly code = "only_admin_before_time"
}

/** Something that a device in step with the server would not send. */
export class InvalidClockRequestError extends DomainError {
  readonly code = "invalid_clock_request"

  constructor(
    override readonly field: "playedS" | "pausedForS" | "clientEventId"
  ) {
    super()
  }
}
