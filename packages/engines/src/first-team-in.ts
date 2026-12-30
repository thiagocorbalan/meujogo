export interface TeamEntry {
  readonly teamId: string
  readonly enteredAtS: number
}

/** The team that gives the result to who played for both in the same match. */
export function firstTeamIn(entries: readonly TeamEntry[]): string | undefined {
  return [...entries].sort(byEntry).at(0)?.teamId
}

export function compareIds(one: string, other: string): number {
  if (one === other) return 0
  return one < other ? -1 : 1
}

function byEntry(one: TeamEntry, other: TeamEntry): number {
  // The id makes two entries at the same second independent of the data order.
  return (
    one.enteredAtS - other.enteredAtS || compareIds(one.teamId, other.teamId)
  )
}
