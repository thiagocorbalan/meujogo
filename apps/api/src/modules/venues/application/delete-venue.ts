import type { VenueRef } from "../../../kernel/venue-vests.js"
import { DefaultVenueRequiredError } from "../domain/venue-errors.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

export class DeleteVenue {
  constructor(private readonly venues: Pick<VenueRepository, "change">) {}

  execute({ groupId, venueId }: VenueRef): Promise<void> {
    return this.venues.change(groupId, async (venues) => {
      const venue = await requireVenue(venues, venueId)
      if (venue.isDefault) throw new DefaultVenueRequiredError()
      await venues.delete(venueId)
    })
  }
}
