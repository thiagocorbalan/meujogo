import type { NewVenue, Venue, VenueChanges } from "../../domain/venue.js"

export const VENUE_REPOSITORY = Symbol("VenueRepository")

export interface VenueRef {
  readonly groupId: string
  readonly venueId: string
}

/** The venues of one group, while nobody else can change them. */
export interface GroupVenues {
  readonly maxTeams: number
  hasDefault(): Promise<boolean>
  /** `null` means that the group has no such venue. */
  find(venueId: string): Promise<Venue | null>
  create(venue: NewVenue): Promise<Venue>
  update(venueId: string, changes: VenueChanges): Promise<Venue>
  unmarkDefault(): Promise<void>
  /** Throws `VenueHasSessionsError` when something still points to the venue. */
  delete(venueId: string): Promise<void>
}

export interface VenueRepository {
  list(groupId: string): Promise<Venue[]>
  /**
   * One change at a time in each group, saved whole or not at all.
   * Throws `VenuesBusyError` when the turn takes too long to come.
   */
  change<Result>(
    groupId: string,
    work: (venues: GroupVenues) => Promise<Result>
  ): Promise<Result>
}
