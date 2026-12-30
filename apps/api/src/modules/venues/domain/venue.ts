import { requireDefaultVests } from "../../../kernel/default-vests.js"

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

/** Whether the change brings something that the venue does not have yet. */
export function changesDetails(
  venue: VenueDetails,
  { name, address, mapsUrl, vestSet }: Partial<VenueDetails>
): boolean {
  return (
    isNew(venue.name, name) ||
    isNew(venue.address, address) ||
    isNew(venue.mapsUrl, mapsUrl) ||
    (vestSet !== undefined && !isSameVestSet(venue.vestSet, vestSet))
  )
}

function isNew(saved: string | null, value: string | null | undefined) {
  return value !== undefined && value !== saved
}

function isSameVestSet(saved: readonly Vest[], vestSet: readonly Vest[]) {
  return (
    saved.length === vestSet.length &&
    saved.every((vest, index) => {
      const other = vestSet[index]
      return (
        vest.name === other?.name &&
        vest.hex === other.hex &&
        vest.isDefault === other.isDefault
      )
    })
  )
}

export function requireVestPerTeam(
  vestSet: readonly Vest[],
  maxTeams: number
): void {
  requireDefaultVests(vestSet, maxTeams, () => ({
    vestSet: [`Faltam cores: o grupo joga com até ${maxTeams} times.`],
  }))
}
