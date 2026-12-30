import type {
  ClockRefusal,
  MatchChange,
  MatchRefusal,
  MatchState,
} from "@meujogo/engines"
import { DomainError, NotFoundError } from "../../../kernel/domain-error.js"
import {
  AssistAlreadySetError,
  AssistNotAllowedError,
  InvalidMatchRequestError,
  MatchNotRunningError,
  PlayerNotOnFieldError,
} from "../domain/match-errors.js"

const ERRORS: Readonly<Record<ClockRefusal | MatchRefusal, () => DomainError>> =
  {
    match_ended: () => new MatchNotRunningError(),
    match_not_running: () => new MatchNotRunningError(),
    impossible_played_second: () => new InvalidMatchRequestError("playedS"),
    impossible_pause_length: () => new InvalidMatchRequestError("pausedForS"),
    unknown_pause: () => new InvalidMatchRequestError("clientEventId"),
    unknown_event: () => new NotFoundError(),
    player_not_on_field: () => new PlayerNotOnFieldError(),
    assist_not_allowed: () => new AssistNotAllowedError(),
    assist_already_set: () => new AssistAlreadySetError(),
  }

export function refusalError(
  refusal: ClockRefusal | MatchRefusal
): DomainError {
  return ERRORS[refusal]()
}

export function requireAccepted(change: MatchChange): MatchState {
  if (!change.accepted) throw refusalError(change.refusal)
  return change.state
}
