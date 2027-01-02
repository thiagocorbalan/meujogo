import Link from "next/link"
import type { ComponentProps } from "react"
import type { GroupRole, Session, SessionMatch } from "@meujogo/shared"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { MatchRow, type MatchRowProps } from "@meujogo/ui/components/mj/match-row"
import { isAdminRole } from "../group-shell/roles"
import { matchPath } from "./session-paths"
import { standingsOf } from "./standings-of"
import { standingsRows } from "./standings-rows"
import { StandingsSection } from "./standings-section"

type Night = Pick<Session, "teams" | "matches" | "plannedMatches">

type NightMatchesProps = Night &
  Pick<Session, "id"> & {
    slug: string
    role: GroupRole
    /** The one on the screen, which does not lead to itself. */
    openMatchId?: string
  }

/** The matches of the session, with the ones that are still to be played. An admin opens the ones that are over. */
export function NightMatches({ slug, role, id, teams, matches, plannedMatches, openMatchId }: NightMatchesProps) {
  const toCome = Math.max(0, plannedMatches - matches.length)
  const canOpen = (match: SessionMatch) => isAdminRole(role) && match.status === "finished" && match.id !== openMatchId
  return (
    <ListGroup title={matches.length + toCome === 1 ? "Partida" : "Partidas"}>
      {matches.map((match) => (
        <MatchRow
          key={match.id}
          number={match.number}
          match={rowOf(match, teams)}
          href={canOpen(match) ? matchPath(slug, id, match.id) : undefined}
          linkComponent={MatchLink}
        />
      ))}
      {Array.from({ length: toCome }, (_, index) => {
        const number = matches.length + index + 1
        return <MatchRow key={number} number={number} />
      })}
    </ListGroup>
  )
}

/** Without reading ahead every match of the list. */
function MatchLink(props: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} />
}

export function NightStandings({ teams, matches }: Pick<Night, "teams" | "matches">) {
  const standings = standingsOf({ teams, matches }).map(({ standing }) => standing)
  const champions = standings.filter(({ isChampion }) => isChampion).map(({ teamId }) => teamId)
  return <StandingsSection rows={standingsRows(teams, standings, champions)} />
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
