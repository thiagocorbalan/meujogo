import type { ReceivedMatch } from "./match-gateway"

/** Another one each time that the match ends, or that a correction changes how it did. */
export function endingOf({ endedAt, advancingTeamId, score }: ReceivedMatch): string {
  return [endedAt, advancingTeamId, score.a, score.b].join()
}
