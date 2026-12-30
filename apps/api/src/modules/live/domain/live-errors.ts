import { DomainError } from "../../../kernel/domain-error.js"

export class TooManyLiveConnectionsError extends DomainError {
  readonly code = "too_many_live_connections"
}

/** The server is stopping. */
export class LiveUpdatesUnavailableError extends DomainError {
  readonly code = "live_updates_unavailable"
}
