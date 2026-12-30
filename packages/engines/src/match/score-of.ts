import type { FieldTeams } from "../field-teams.ts"
import type { Score, ScoringEvent } from "./types.ts"

/** The only source of the score: the events that were not voided. */
export function scoreOf(
  events: readonly ScoringEvent[],
  teams: FieldTeams
): Score {
  const scorers = events.flatMap((event) => {
    const teamId = teamThatScored(event, teams)
    return event.isVoided || teamId === null ? [] : [teamId]
  })
  const goalsOf = (teamId: string) =>
    scorers.filter((scorer) => scorer === teamId).length
  return { a: goalsOf(teams.teamAId), b: goalsOf(teams.teamBId) }
}

function teamThatScored(
  { type, teamId }: ScoringEvent,
  teams: FieldTeams
): string | null {
  const opponentId = opponentOf(teamId, teams)
  switch (type) {
    case "goal":
      return teamId
    case "own_goal":
      return opponentId
    case "missed_penalty":
      return null
  }
}

function opponentOf(teamId: string, { teamAId, teamBId }: FieldTeams): string {
  if (teamId === teamAId) return teamBId
  if (teamId === teamBId) return teamAId
  throw new RangeError(`team of the event is not in the match: ${teamId}`)
}
