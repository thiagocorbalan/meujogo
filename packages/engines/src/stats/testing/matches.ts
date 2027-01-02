import type { MatchEvent, MatchStay } from "../../match/types.ts"
import { score } from "../../standings/testing/night.ts"
import type { PlayedMatch } from "../types.ts"

interface MatchPeople {
  readonly stays: readonly MatchStay[]
  readonly events?: readonly MatchEvent[]
  readonly playedS?: number
}

/** `matchOf("m1", "A 2-1 B", { stays })`, with an id of its own for each event. */
export function matchOf(
  id: string,
  result: string,
  { stays, events = [], playedS = 600 }: MatchPeople
): PlayedMatch {
  const [teamAId = "", goals = "", teamBId = ""] = result.split(" ")
  return {
    id,
    ...score(teamAId + teamBId, goals),
    playedS,
    stays,
    events: events.map((event, index) => ({
      ...event,
      clientEventId: `${id}-${String(index)}`,
    })),
  }
}
