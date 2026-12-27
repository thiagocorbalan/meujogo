import {
  requireVestPerTeam,
  type Venue,
  type VenueInput,
} from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"

export class CreateVenue {
  constructor(private readonly venues: Pick<VenueRepository, "change">) {}

  execute(input: { groupId: string; venue: VenueInput }): Promise<Venue> {
    const { name, address = null, mapsUrl = null, vestSet } = input.venue
    return this.venues.change(input.groupId, async (venues) => {
      requireVestPerTeam(vestSet, venues.maxTeams)
      const isDefault = !(await venues.hasDefault())
      return venues.create({ name, address, mapsUrl, vestSet, isDefault })
    })
  }
}
