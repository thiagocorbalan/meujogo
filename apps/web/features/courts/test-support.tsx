import { DEFAULT_VEST_SET, type Venue } from "@meujogo/shared"
import { SLUG } from "../players/test-support"

export const COURTS_PATH = `/groups/${SLUG}/venues`

let created = 0

export function courtOf(fields: Partial<Venue>): Venue {
  created += 1
  return {
    id: `22222222-2222-4222-8222-${String(created).padStart(12, "0")}`,
    name: "Arena Vila Madalena",
    address: null,
    mapsUrl: null,
    vestSet: [...DEFAULT_VEST_SET],
    isDefault: false,
    isArchived: false,
    ...fields,
  }
}
