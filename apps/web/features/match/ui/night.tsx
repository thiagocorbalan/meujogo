import type { Session, SessionMatch } from "@meujogo/shared"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import { MatchRow, type MatchRowProps } from "@meujogo/ui/components/mj/match-row"
import { StandingsTable } from "@meujogo/ui/components/mj/standings-table"
import { standingsOf } from "../application/standings-of"

type Night = Pick<Session, "teams" | "matches" | "plannedMatches">

/** The matches of the session, with the ones that are still to be played. */
export function NightMatches({ teams, matches, plannedMatches }: Night) {
  const toCome = Math.max(0, plannedMatches - matches.length)
  return (
    <ListGroup title="Partidas">
      {matches.map((match) => (
        <MatchRow key={match.id} number={match.number} match={rowOf(match, teams)} />
      ))}
      {Array.from({ length: toCome }, (_, index) => {
        const number = matches.length + index + 1
        return <MatchRow key={number} number={number} />
      })}
    </ListGroup>
  )
}

export function NightStandings({ teams, matches }: Pick<Night, "teams" | "matches">) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Classificação" />
      <StandingsTable
        label="Classificação"
        teams={standingsOf({ teams, matches }).map(({ team, standing }) => ({
          id: team.id,
          hex: team.colorHex,
          name: team.colorName,
          position: standing.position,
          leader: standing.isChampion,
          points: standing.points,
          played: standing.matches,
          wins: standing.wins,
          draws: standing.draws,
          losses: standing.losses,
          goalDifference: standing.goalDifference,
        }))}
      />
    </section>
  )
}

/** Without one of its teams in the session, the match shows as one to be defined. */
function rowOf(match: SessionMatch, teams: Session["teams"]): MatchRowProps["match"] {
  const [home, away, staying] = [match.teamAId, match.teamBId, match.advancingTeamId].map((wanted) =>
    teams.find(({ id }) => id === wanted)
  )
  if (!home || !away) return undefined
  const isDraw = match.status === "finished" && match.score.a === match.score.b
  return {
    home: { hex: home.colorHex, name: home.colorName },
    away: { hex: away.colorHex, name: away.colorName },
    homeGoals: match.score.a,
    awayGoals: match.score.b,
    live: match.status === "in_progress",
    note: isDraw && staying ? `Empate · ${staying.colorName} ficou` : undefined,
  }
}
