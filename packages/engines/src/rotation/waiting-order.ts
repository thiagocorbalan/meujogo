import { playedIn, yieldingTeamOf } from "./finished-match.ts"
import { leaverByTimeOnField } from "./time-on-field.ts"
import type { FinishedMatch, RotationTeam } from "./types.ts"

interface Wait {
  readonly teamId: string
  /** How many matches had finished when the wait began. */
  readonly since: number
  /** Among waits that began together. */
  readonly place: number
}

const FIRST_TO_LEAVE = 0
const LAST_TO_LEAVE = 1
const NEVER_PLAYED = 2

/**
 * Every team, from the longest wait to the shortest. The teams of the last
 * match come as if both had just left the field.
 */
export function waitingOrder(
  teams: readonly RotationTeam[],
  matches: readonly FinishedMatch[]
): string[] {
  // The sort is stable, so teams that never played keep the creation order.
  return teams
    .map((team) => waitOf(team, matches))
    .sort((one, other) => one.since - other.since || one.place - other.place)
    .map(({ teamId }) => teamId)
}

function waitOf(
  { id, matchesBeforeCreation }: RotationTeam,
  matches: readonly FinishedMatch[]
): Wait {
  const lastPlayed = matches.findLastIndex((match) => playedIn(match, id))
  if (lastPlayed === -1) {
    return { teamId: id, since: matchesBeforeCreation, place: NEVER_PLAYED }
  }
  const since = lastPlayed + 1
  const isFirstToLeave = firstToLeave(matches.slice(0, since)) === id
  return {
    teamId: id,
    since,
    place: isFirstToLeave ? FIRST_TO_LEAVE : LAST_TO_LEAVE,
  }
}

function firstToLeave(matches: readonly FinishedMatch[]): string {
  return (
    yieldingTeamOf(matches[matches.length - 1]) ?? leaverByTimeOnField(matches)
  )
}
