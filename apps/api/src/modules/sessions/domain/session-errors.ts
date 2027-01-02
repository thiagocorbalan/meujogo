import { DomainError } from "../../../kernel/domain-error.js"
import type { VestRefusal } from "../../../kernel/venue-vests.js"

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

export class GoalkeeperLimitReachedError extends DomainError {
  readonly code = "goalkeeper_limit_reached"
  override readonly details: { readonly limit: number }

  constructor(limit: number) {
    super()
    this.details = { limit }
  }
}

/** Of an edit in the group, which does not say the game. */
export class GoalkeeperLimitInGameError extends DomainError {
  readonly code = "goalkeeper_limit_in_game"
  override readonly field = "position"
  override readonly details: {
    readonly limit: number
    readonly startsAt: string
  }

  constructor(limit: number, startsAt: Date) {
    super()
    this.details = { limit, startsAt: startsAt.toISOString() }
  }
}

export class AnswerDeadlinePassedError extends DomainError {
  readonly code = "answer_deadline_passed"
}

export class NoOpenSpotError extends DomainError {
  readonly code = "no_open_spot"
}

export class NotEnoughPlayersError extends DomainError {
  readonly code = "not_enough_players"
  override readonly details: { readonly missingPlayers: number }

  constructor(missingPlayers: number) {
    super()
    this.details = { missingPlayers }
  }
}

export class TooManyPlayersError extends DomainError {
  readonly code = "too_many_players"
}

export class TeamsLockedError extends DomainError {
  readonly code = "teams_locked"
}

/** The answers or the saved teams are no longer the ones of the screen. */
export class AttendanceChangedError extends DomainError {
  readonly code = "attendance_changed"
}

/** The screen does not let teams like these be saved. */
export class InvalidLineupError extends DomainError {
  readonly code = "validation_failed"
  override readonly field = "teams"
}

export class VestAlreadyTakenError extends DomainError {
  readonly code = "vest_already_taken"
  override readonly details: { readonly teamName: string }

  constructor(teamName: string) {
    super()
    this.details = { teamName }
  }
}

export class GoalkeepersLockedError extends DomainError {
  readonly code = "goalkeepers_locked"
}

export class SingleMatchNeedsTwoTeamsError extends DomainError {
  readonly code = "single_match_needs_two_teams"
}

export class SessionNotClosedError extends DomainError {
  readonly code = "session_not_closed"
}

export type SetupRefusal =
  | VestRefusal
  | "team_gone"
  | "mode_has_no_goalkeeper"
  | "unknown_slot"
  | "slot_taken"
  | "player_repeated"
  | "player_unavailable"
  | "replacement_required"
  | "replacement_unavailable"

/** Something chosen on a screen that is older than the session, or did not come from it. */
export class InvalidSetupError extends DomainError {
  readonly code = "invalid_setup"

  constructor(
    override readonly field: string,
    readonly reason: SetupRefusal
  ) {
    super()
  }
}
