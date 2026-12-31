import { teamStandingSchema, type TeamStanding } from "@meujogo/shared"

const FIELDS = teamStandingSchema.keyof().options

/** In the same order too: tied teams come in the order of the session. */
export function isSameStandings(
  one: readonly TeamStanding[],
  other: readonly TeamStanding[]
): boolean {
  return (
    one.length === other.length &&
    one.every((standing, index) =>
      FIELDS.every((field) => standing[field] === other[index]?.[field])
    )
  )
}
