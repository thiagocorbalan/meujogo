import type { FieldTeams } from "../field-teams.ts"
import type { SessionPlayer } from "../goalkeepers/types.ts"
import { openStayOf } from "./lineup.ts"
import { findInSquad, originOf, type Squad } from "./squad.ts"
import type { MatchStay } from "./types.ts"

export interface MatchOnField {
  readonly teams: FieldTeams
  /** Omitted before the match starts, when whoever is of the two teams will be on the field. */
  readonly stays?: readonly MatchStay[] | undefined
}

/** Where the rules of the goalkeeper find that player. Without a match, nobody is on the field. */
export function sessionPlayerOf(
  id: string,
  squad: Squad,
  match: MatchOnField | null
): SessionPlayer {
  const teamId = match && teamOnFieldOf(id, squad, match)
  if (teamId) return { id, situation: "on_field", teamId }
  const origin = originOf(squad, id, match?.teams ?? null)
  switch (origin?.from) {
    case "goalkeepers":
      return { id, situation: "available_goalkeeper" }
    case "team":
      return { id, situation: "waiting_team" }
    case "team_on_field":
      return { id, situation: "off_field", teamId: origin.teamId }
    case "queue":
      return { id, situation: "queue" }
    default:
      return { id, situation: "unavailable" }
  }
}

function teamOnFieldOf(
  id: string,
  squad: Squad,
  { teams: { teamAId, teamBId }, stays }: MatchOnField
): string | null {
  if (stays === undefined) {
    const origin = originOf(squad, id, null)
    if (origin?.from !== "team") return null
    const { teamId } = origin
    return teamId === teamAId || teamId === teamBId ? teamId : null
  }
  const stay = openStayOf(stays, id)
  if (!stay) return null
  const isOfTheTeam = findInSquad(squad.players, id)?.teamId === stay.teamId
  // A goalkeeper without a team may go to the other goal.
  return stay.role === "outfield" || isOfTheTeam ? stay.teamId : null
}
