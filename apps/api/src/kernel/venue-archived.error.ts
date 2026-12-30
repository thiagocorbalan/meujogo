import { DomainError } from "./domain-error.js"

export class VenueArchivedError extends DomainError {
  readonly code = "venue_archived"
}
