import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Venue } from "../domain/venue.js"
import type { GroupVenues } from "./ports/venue-repository.js"

export async function requireVenue(
  venues: Pick<GroupVenues, "find">,
  venueId: string
): Promise<Venue> {
  const venue = await venues.find(venueId)
  if (!venue) throw new NotFoundError()
  return venue
}
