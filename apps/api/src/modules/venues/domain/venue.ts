import { NotEnoughDefaultVestsError } from "./venue-errors.js"

export interface Vest {
  readonly name: string
  readonly hex: string
  /** A default vest belongs to a team; the others are extras for a swap. */
  readonly isDefault: boolean
}

export interface VenueDetails {
  readonly name: string | null
  readonly address: string | null
  readonly mapsUrl: string | null
  readonly vestSet: Vest[]
}

export interface NewVenue extends VenueDetails {
  readonly isDefault: boolean
}

export interface Venue extends NewVenue {
  readonly id: string
  readonly archivedAt: Date | null
}

export type VenueInput = Partial<VenueDetails> &
  Pick<VenueDetails, "name" | "vestSet">

export type VenueChanges = Partial<Omit<Venue, "id">>

export function requireVestPerTeam(
  vestSet: readonly Vest[],
  maxTeams: number
): void {
  const defaults = vestSet.filter(({ isDefault }) => isDefault)
  if (defaults.length < maxTeams) throw new NotEnoughDefaultVestsError(maxTeams)
}
