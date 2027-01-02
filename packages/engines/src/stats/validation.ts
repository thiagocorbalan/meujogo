import type { MatchStay } from "../match/types.ts"
import {
  assertParticipations,
  assertScorerMatches,
} from "../standings/validation.ts"
import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"
import { countedEvents, type CountedEvent } from "./counted-events.ts"
import type { PlayedMatch } from "./types.ts"

export function assertPlayedMatches(matches: readonly PlayedMatch[]): void {
  assertScorerMatches(matches)
  for (const match of matches) {
    const { id, playedS, stays, events } = match
    assertIntegerAtLeast(`playedS of ${id}`, playedS, 0)
    assertParticipations(
      stays.map((stay) => ({ ...stay, matchId: id })),
      [match]
    )
    stays.forEach(assertEnd)
    assertUniqueIds(
      `events of ${id}`,
      events.map(({ clientEventId }) => ({ id: clientEventId }))
    )
    assertEvents(countedEvents(events), match)
  }
}

function assertEnd({ playerId, enteredAtS, leftAtS }: MatchStay): void {
  if (leftAtS === null) return
  assertIntegerAtLeast(`leftAtS of ${playerId}`, leftAtS, enteredAtS)
}

function assertEvents(
  events: readonly CountedEvent[],
  { id, teamAId, teamBId, stays }: PlayedMatch
): void {
  const playerIds = new Set(stays.map(({ playerId }) => playerId))
  for (const event of events) {
    const { clientEventId, teamId, minuteS, playerId } = event
    if (teamId !== teamAId && teamId !== teamBId) {
      throw new RangeError(`${teamId} is not a team of match ${id}`)
    }
    if (minuteS !== null) {
      assertIntegerAtLeast(`minuteS of ${clientEventId}`, minuteS, 0)
    }
    // Undoing a substitution may take the stay of who already has an assist.
    const savedBy = event.type === "goal" ? null : event.relatedPlayerId
    for (const person of [playerId, savedBy]) {
      if (person !== null && !playerIds.has(person)) {
        throw new RangeError(`${person} did not play match ${id}`)
      }
    }
  }
}
