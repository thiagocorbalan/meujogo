import type { MatchStay } from "@meujogo/engines"
import type {
  Participation,
  ParticipationChanges,
} from "./ports/match-store.js"

/** What has to be written for the stays of the match to be the ones that the engine answered. */
export function participationChangesOf(
  before: readonly Participation[],
  after: readonly MatchStay[]
): ParticipationChanges {
  const kept = new Map(
    after.filter(isKnown).map((stay) => [stay.id, stay.leftAtS])
  )
  return {
    removedIds: before.filter(({ id }) => !kept.has(id)).map(({ id }) => id),
    changed: before.flatMap(({ id, leftAtS }) => {
      const now = kept.get(id)
      return now === undefined || now === leftAtS ? [] : [{ id, leftAtS: now }]
    }),
    entered: after.filter((stay) => !isKnown(stay)),
  }
}

/** The engine keeps what it does not know of a stay, and a new one has no id. */
function isKnown(stay: MatchStay): stay is Participation {
  return "id" in stay
}
