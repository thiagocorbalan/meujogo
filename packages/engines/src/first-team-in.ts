import { compareIds } from "./compare-ids.ts"

export interface TeamEntry {
  readonly teamId: string
  readonly enteredAtS: number
}

/** The team that gives the result to who played for both in the same match. */
export function firstTeamIn(entries: readonly TeamEntry[]): string | undefined {
  return [...entries].sort(byEntry).at(0)?.teamId
}

function byEntry(one: TeamEntry, other: TeamEntry): number {
  // The id makes two entries at the same second independent of the data order.
  return (
    one.enteredAtS - other.enteredAtS || compareIds(one.teamId, other.teamId)
  )
}
