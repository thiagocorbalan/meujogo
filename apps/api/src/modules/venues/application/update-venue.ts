import type { VenueRef } from "../../../kernel/venue-vests.js"
import {
  requireVestPerTeam,
  type Venue,
  type VenueDetails,
} from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

export class UpdateVenue {
  constructor(private readonly venues: Pick<VenueRepository, "change">) {}

  execute(
    { groupId, venueId }: VenueRef,
    changes: Partial<VenueDetails>
  ): Promise<Venue> {
    return this.venues.change(groupId, async (venues) => {
      await requireVenue(venues, venueId)
      if (changes.vestSet) requireVestPerTeam(changes.vestSet, venues.maxTeams)
      return venues.update(venueId, changes)
    })
  }
}
