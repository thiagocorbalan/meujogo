import type { SeasonPlayer } from "./season-player.js"

export interface RankingFilter {
  readonly includeGuests: boolean
}

/** The list without guests is also who competes for the titles of the season. */
export const WITHOUT_GUESTS: RankingFilter = { includeGuests: false }

export function isListed(
  { type, status }: Pick<SeasonPlayer, "type" | "status">,
  { includeGuests }: RankingFilter
): boolean {
  return status !== "inactive" && (type === "regular" || includeGuests)
}
