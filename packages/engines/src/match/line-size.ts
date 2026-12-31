import { staysAtStart } from "./lineup.ts"
import type { MatchState, MatchStay } from "./types.ts"

/** How many of the team are on the field, without the goalkeeper. */
export function lineSizeOf(
  stays: readonly MatchStay[],
  teamId: string
): number {
  return stays.filter(
    (stay) =>
      stay.role === "outfield" &&
      stay.teamId === teamId &&
      stay.leftAtS === null
  ).length
}

/** How many fit there: a team that started with more than the usual may have them back. */
export function lineLimitOf(
  state: Pick<MatchState, "stays" | "events" | "playersPerTeam">,
  teamId: string
): number {
  return Math.max(
    state.playersPerTeam ?? Infinity,
    lineSizeOf(staysAtStart(state), teamId)
  )
}
