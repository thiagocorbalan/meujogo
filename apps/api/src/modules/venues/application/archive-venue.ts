import type { VenueRef } from "../../../kernel/venue-vests.js"
import { DefaultVenueRequiredError } from "../domain/venue-errors.js"
import type { Venue } from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

export class ArchiveVenue {
  constructor(
    private readonly venues: Pick<VenueRepository, "change">,
    private readonly now: () => Date
  ) {}

  execute({ groupId, venueId }: VenueRef): Promise<Venue> {
    return this.venues.change(groupId, async (venues) => {
      const venue = await requireVenue(venues, venueId)
      if (venue.isDefault) throw new DefaultVenueRequiredError()
      if (venue.archivedAt) return venue
      return venues.update(venueId, { archivedAt: this.now() })
    })
  }
}
