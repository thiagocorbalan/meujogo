import type { FieldTeams } from "../field-teams.ts"
import type { MatchEvent, Score } from "./types.ts"

/** The types of event that change the score. */
export const SCORING_TYPES = [
  "goal",
  "own_goal",
] as const satisfies readonly MatchEvent["type"][]

/** An event that counts for the score, with only what the score needs. */
export interface ScoringEvent {
  readonly type: (typeof SCORING_TYPES)[number]
  readonly teamId: string
}

/** The only source of the score: the events that were not voided. */
export function scoreOf(
  events: readonly (MatchEvent | ScoringEvent)[],
  teams: FieldTeams
): Score {
  const scorers = events.flatMap((event) => {
    const type = SCORING_TYPES.find((scoring) => scoring === event.type)
    const isVoided = "isVoided" in event && event.isVoided
    if (!type || isVoided) return []
    return [teamThatScored({ type, teamId: event.teamId }, teams)]
  })
  const goalsOf = (teamId: string) =>
    scorers.filter((scorer) => scorer === teamId).length
  return { a: goalsOf(teams.teamAId), b: goalsOf(teams.teamBId) }
}

export function teamThatScored(
  { type, teamId }: ScoringEvent,
  teams: FieldTeams
): string {
  const opponentId = opponentOf(teamId, teams)
  switch (type) {
    case "goal":
      return teamId
    case "own_goal":
      return opponentId
  }
}

function opponentOf(teamId: string, { teamAId, teamBId }: FieldTeams): string {
  if (teamId === teamAId) return teamBId
  if (teamId === teamBId) return teamAId
  throw new RangeError(`team of the event is not in the match: ${teamId}`)
}
