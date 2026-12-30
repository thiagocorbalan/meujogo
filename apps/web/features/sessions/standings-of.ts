import { rankTeams, type TeamStanding } from "@meujogo/engines"
import type { Session, SessionTeam } from "@meujogo/shared"

export type SessionStanding = { readonly team: SessionTeam; readonly standing: TeamStanding }

/** Of the matches that are over. */
export function standingsOf({ teams, matches }: Pick<Session, "teams" | "matches">): SessionStanding[] {
  const standings = rankTeams({
    teamIds: teams.map(({ id }) => id),
    matches: matches
      .filter(({ status }) => status === "finished")
      .map(({ teamAId, teamBId, score }) => ({ teamAId, teamBId, goalsA: score.a, goalsB: score.b })),
  })
  return standings.flatMap((standing) => {
    const team = teams.find(({ id }) => id === standing.teamId)
    return team ? [{ team, standing }] : []
  })
}
