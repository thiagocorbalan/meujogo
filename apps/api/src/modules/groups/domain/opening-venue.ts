import { requireDefaultVests } from "../../../kernel/default-vests.js"

interface Vest {
  readonly name: string
  readonly hex: string
  readonly isDefault: boolean
}

export interface OpeningVenueInput {
  readonly name: string | null
  readonly address?: string | null | undefined
  readonly mapsUrl?: string | null | undefined
  readonly vestSet: readonly Vest[]
}

export interface OpeningVenue {
  readonly name: string | null
  readonly address: string | null
  readonly mapsUrl: string | null
  readonly vestSet: Vest[]
  readonly isDefault: true
}

export function openingVenue(
  { name, address = null, mapsUrl = null, vestSet }: OpeningVenueInput,
  maxTeams: number
): OpeningVenue {
  requireDefaultVests(vestSet, maxTeams, () => ({
    "venue.vestSet": [`Faltam cores: o grupo joga com até ${maxTeams} times.`],
  }))
  return { name, address, mapsUrl, vestSet: [...vestSet], isDefault: true }
}
