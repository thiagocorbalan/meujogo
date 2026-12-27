import type { Venue } from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"

export class ListVenues {
  constructor(private readonly venues: Pick<VenueRepository, "list">) {}

  execute(groupId: string): Promise<Venue[]> {
    return this.venues.list(groupId)
  }
}
