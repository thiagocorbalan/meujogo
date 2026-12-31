export interface TeamEntry {
  readonly teamId: string
  readonly enteredAtS: number
}

/**
 * The team that gives the result to who played for both in the same match. Of two entries
 * at the same second, as in a pause, the one that was recorded first: they come in that order.
 */
export function firstTeamIn(entries: readonly TeamEntry[]): string | undefined {
  return entries
    .toSorted((one, other) => one.enteredAtS - other.enteredAtS)
    .at(0)?.teamId
}
