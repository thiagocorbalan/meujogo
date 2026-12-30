import type { MatchChange, MatchRefusal, MatchState } from "@meujogo/engines"
import { DomainError, NotFoundError } from "../../../kernel/domain-error.js"
import {
  AssistAlreadySetError,
  AssistNotAllowedError,
  InvalidMatchRequestError,
  MatchNotRunningError,
  NotLastEventError,
  PlayerNotOnFieldError,
} from "../domain/match-errors.js"

const ERRORS: Readonly<Record<MatchRefusal, () => DomainError>> = {
  match_not_running: () => new MatchNotRunningError(),
  impossible_played_second: () => new InvalidMatchRequestError("playedS"),
  impossible_pause_length: () => new InvalidMatchRequestError("pausedForS"),
  unknown_pause: () => new InvalidMatchRequestError("clientEventId"),
  unknown_event: () => new NotFoundError(),
  player_not_on_field: () => new PlayerNotOnFieldError(),
  assist_not_allowed: () => new AssistNotAllowedError(),
  assist_already_set: () => new AssistAlreadySetError(),
  not_last_event: () => new NotLastEventError(),
  event_id_taken: () => new InvalidMatchRequestError("clientEventId"),
  impossible_minute: () => new InvalidMatchRequestError("minuteS"),
}

export function requireAccepted(change: MatchChange): MatchState {
  if (!change.accepted) throw ERRORS[change.refusal]()
  return change.state
}
