import type { OpenGames } from "../../../kernel/open-games.js"
import type { VenueRef } from "../../../kernel/venue-vests.js"
import {
  changesDetails,
  requireVestPerTeam,
  type Venue,
  type VenueDetails,
} from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

export class UpdateVenue {
  constructor(
    private readonly venues: Pick<VenueRepository, "change">,
    private readonly openGames: Pick<OpenGames, "venueChanged">
  ) {}

  async execute(
    { groupId, venueId }: VenueRef,
    changes: Partial<VenueDetails>
  ): Promise<Venue> {
    const { venue, isChanged } = await this.venues.change(
      groupId,
      async (venues) => {
        const saved = await requireVenue(venues, venueId)
        const isChanged = changesDetails(saved, changes)
        if (changes.vestSet)
          requireVestPerTeam(changes.vestSet, venues.maxTeams)
        return { venue: await venues.update(venueId, changes), isChanged }
      }
    )
    if (isChanged) this.openGames.venueChanged({ groupId, venueId })
    return venue
  }
}
