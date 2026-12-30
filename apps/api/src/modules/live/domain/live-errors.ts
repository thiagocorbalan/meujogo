import { DomainError } from "../../../kernel/domain-error.js"

/** The server is stopping, or has no place left. */
export class LiveUpdatesUnavailableError extends DomainError {
  readonly code = "live_updates_unavailable"
}
