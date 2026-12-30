import type { GoalkeeperRequest } from "./types.ts"

export function peopleIn(requests: readonly GoalkeeperRequest[]): string[] {
  return requests.flatMap(({ playerId, replacementId }) =>
    replacementId === undefined ? [playerId] : [playerId, replacementId]
  )
}

export function hasRepeatedPerson(
  requests: readonly GoalkeeperRequest[]
): boolean {
  const people = peopleIn(requests)
  return new Set(people).size < people.length
}
