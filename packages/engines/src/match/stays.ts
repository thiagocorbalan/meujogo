import type { MatchStay } from "./types.ts"

/** Where the player is in that second, or was in the match when it is not known. */
export function stayAt(
  stays: readonly MatchStay[],
  playerId: string,
  second: number | null
): MatchStay | undefined {
  return lastToStart(
    stays.filter(
      (stay) => stay.playerId === playerId && includesSecond(stay, second)
    )
  )
}

export function goalkeeperAgainst(
  stays: readonly MatchStay[],
  teamId: string,
  second: number | null
): MatchStay | undefined {
  return lastToStart(
    stays.filter(
      (stay) =>
        stay.role === "goalkeeper" &&
        stay.teamId !== teamId &&
        // Who left the goal for the line in that second is no longer in it.
        stayAt(stays, stay.playerId, second) === stay
    )
  )
}

function includesSecond(
  { enteredAtS, leftAtS }: MatchStay,
  second: number | null
): boolean {
  return (
    second === null ||
    (enteredAtS <= second && (leftAtS === null || second <= leftAtS))
  )
}

/** The last one of the player, over or not. */
export function lastStayOf<Stay extends MatchStay>(
  stays: readonly Stay[],
  playerId: string
): Stay | undefined {
  return lastToStart(stays.filter((stay) => stay.playerId === playerId))
}

export function lastToStart<Stay extends MatchStay>(
  stays: readonly Stay[]
): Stay | undefined {
  return stays
    .toSorted((a, b) => a.enteredAtS - b.enteredAtS || compareEnds(a, b))
    .at(-1)
}

function compareEnds(a: MatchStay, b: MatchStay): number {
  // Two open stays give `Infinity - Infinity`, and the order cannot be `NaN`.
  return (a.leftAtS ?? Infinity) - (b.leftAtS ?? Infinity) || 0
}
