import { DomainError } from "../../../kernel/domain-error.js"

export class NotEnoughDefaultVestsError extends DomainError {
  readonly code = "not_enough_default_vests"
  override readonly details: {
    readonly fields: { readonly vestSet: readonly string[] }
  }

  constructor(maxTeams: number) {
    super()
    this.details = {
      fields: {
        vestSet: [`Faltam cores: o grupo joga com até ${maxTeams} times.`],
      },
    }
  }
}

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
