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

export class TooManyPausesError extends DomainError {
  readonly code = "too_many_pauses"
}

export class TooManyReopeningsError extends DomainError {
  readonly code = "too_many_reopenings"
}

export class TooManyEventsError extends DomainError {
  readonly code = "too_many_events"
}

export class PlayerNotOnFieldError extends DomainError {
  readonly code = "player_not_on_field"
}

/** Injured, on the field, of the other team that plays, or no longer where the screen showed. */
export class PlayerNotAvailableError extends DomainError {
  readonly code = "player_not_available"
}

export class SecondGoalkeeperError extends DomainError {
  readonly code = "second_goalkeeper"
}

export class AssistNotAllowedError extends DomainError {
  readonly code = "assist_not_allowed"
}

export class AssistAlreadySetError extends DomainError {
  readonly code = "assist_already_set"
}

export class NotLastEventError extends DomainError {
  readonly code = "not_last_event"
}

export class PlaceTakenError extends DomainError {
  readonly code = "place_taken"
}

export class SessionClosedError extends DomainError {
  readonly code = "session_closed"
}

export class OnlyAdminBeforeTimeError extends DomainError {
  readonly code = "only_admin_before_time"
}

export class OnlyAdminBeforeLimitError extends DomainError {
  readonly code = "only_admin_before_limit"
}

export class StandingsChangedError extends DomainError {
  readonly code = "standings_changed"
}

export type MatchRequestField =
  | "teamAId"
  | "teamBId"
  | "teamId"
  | "leavingPlayerIds"
  | "clientEventId"
  | "playedS"
  | "pausedForS"
  | "minuteS"
  | "type"
  | "slot"
  | "replacementPlayerId"
  | "eventId"

/** What is wrong with the field, when it is not always the same. */
export type MatchRequestProblem = MatchRequestField | "typeOfWhoReturns"

/** Something that a device in step with the server would not send. */
export class InvalidMatchRequestError extends DomainError {
  readonly code = "invalid_match_request"

  constructor(
    override readonly field: MatchRequestField,
    readonly problem: MatchRequestProblem = field
  ) {
    super()
  }
}
