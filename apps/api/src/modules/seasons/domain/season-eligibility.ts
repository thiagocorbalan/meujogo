import type { SeasonPlayer } from "./season-player.js"

export type PlayerSituation = Pick<SeasonPlayer, "type" | "status">

export interface SeasonPart {
  /** In the ranking, for who is not active. */
  readonly isListed: boolean
  /** For a regular who is not active. */
  readonly competesForTitle: boolean
  /** For anyone. */
  readonly competesForTopScorer: boolean
}

export const SEASON_ELIGIBILITY = Symbol("SeasonEligibility")

/** The part that each player has in the season, where the type and being active do not settle it. */
export type SeasonEligibility = (player: PlayerSituation) => SeasonPart

export interface RankingFilter {
  readonly includeGuests: boolean
}

export function isListed(
  player: PlayerSituation,
  { includeGuests }: RankingFilter,
  eligibility: SeasonEligibility
): boolean {
  if (player.type === "guest" && !includeGuests) return false
  return player.status === "active" || eligibility(player).isListed
}

export function competesForTitle(
  player: PlayerSituation,
  eligibility: SeasonEligibility
): boolean {
  if (player.type === "guest") return false
  return player.status === "active" || eligibility(player).competesForTitle
}
