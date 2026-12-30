export interface SessionProgress {
  readonly status: string
  readonly plannedMatches: number
  readonly matches: readonly { readonly status: string }[]
}

/** Between two matches: from the end of one until the next one starts. */
export function awaitsNextMatch({
  status,
  plannedMatches,
  matches,
}: SessionProgress): boolean {
  return (
    status === "in_progress" &&
    matches.length < plannedMatches &&
    matches.every((match) => match.status === "finished")
  )
}
