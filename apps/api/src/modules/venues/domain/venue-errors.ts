import { DomainError } from "../../../kernel/domain-error.js"

export class DefaultVenueRequiredError extends DomainError {
  readonly code = "default_venue_required"
}

export class VenueHasSessionsError extends DomainError {
  readonly code = "venue_has_sessions"
}

export class VenueArchivedError extends DomainError {
  readonly code = "venue_archived"
}

export class VenuesBusyError extends DomainError {
  readonly code = "venues_busy"
}
