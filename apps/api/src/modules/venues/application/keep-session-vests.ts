import { MAX_VESTS, comparableVestName } from "@meujogo/shared"
import type {
  NewVest,
  VenueRef,
  VenueVests,
  VestAddition,
  VestRefusal,
} from "../../../kernel/venue-vests.js"
import type { Vest } from "../domain/venue.js"
import type { VenueRepository } from "./ports/venue-repository.js"
import { requireVenue } from "./require-venue.js"

/** For the colors chosen on the day of a game, one at a time. */
export class KeepSessionVests implements VenueVests {
  constructor(private readonly venues: Pick<VenueRepository, "change">) {}

  lock(groupId: string): Promise<void> {
    return this.venues.change(groupId, async () => undefined)
  }

  addExtra(
    { groupId, venueId }: VenueRef,
    { name, hex }: NewVest
  ): Promise<VestAddition> {
    return this.venues.change(groupId, async (venues) => {
      const { vestSet } = await requireVenue(venues, venueId)
      if (vestSet.some((vest) => vest.hex === hex)) return "kept"
      const refusal = refusalOf(vestSet, name)
      if (refusal) return refusal
      await venues.update(venueId, {
        vestSet: [...vestSet, { name, hex, isDefault: false }],
      })
      return "added"
    })
  }
}

function refusalOf(vestSet: readonly Vest[], name: string): VestRefusal | null {
  const isNameTaken = vestSet.some(
    (vest) => comparableVestName(vest.name) === comparableVestName(name)
  )
  if (isNameTaken) return "name_taken"
  return vestSet.length >= MAX_VESTS ? "vest_set_full" : null
}
