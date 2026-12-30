import { VenueArchivedError } from "../../../kernel/venue-archived.error.js"
import type { VenueRef } from "../../../kernel/venue-vests.js"
import { requireVestPerTeam, type Venue } from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

export class MakeVenueDefault {
  constructor(private readonly venues: Pick<VenueRepository, "change">) {}

  execute({ groupId, venueId }: VenueRef): Promise<Venue> {
    return this.venues.change(groupId, async (venues) => {
      const venue = await requireVenue(venues, venueId)
      if (venue.isDefault) return venue
      if (venue.archivedAt) throw new VenueArchivedError()
      requireVestPerTeam(venue.vestSet, venues.maxTeams)
      await venues.unmarkDefault()
      return venues.update(venueId, { isDefault: true })
    })
  }
}
