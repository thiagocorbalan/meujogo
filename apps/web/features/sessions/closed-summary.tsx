import type { RefObject } from "react"
import type { Session, SessionResult, SessionTeam } from "@meujogo/shared"
import { ChampionHero } from "@meujogo/ui/components/mj/champion-hero"
import { EloChangeRow } from "@meujogo/ui/components/mj/elo-change-row"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"
import { championsText } from "./closing-texts"
import { NightMatches } from "./night"
import { StandingsSection, standingsRows } from "./standings-section"
import { WhenAndWhere } from "./when-and-where"

type ClosedSummaryProps = {
  session: Session
  result: SessionResult
  /** What takes the focus of who closed the session. */
  championRef?: RefObject<HTMLElement | null>
}

/** How a session ended, as it was saved. */
export function ClosedSummary({ session, result, championRef }: ClosedSummaryProps) {
  const { teams, matches } = session
  const { standings, elo } = result
  const champions = championsOf(teams, result)

  return (
    <>
      <WhenAndWhere session={session} />
      <ChampionHero
        ref={championRef}
        tabIndex={-1}
        aria-label={championsText(champions)}
        champions={champions.map(({ id, name, colorHex }) => ({ id, name, hex: colorHex }))}
        points={standings[0]?.points ?? 0}
      />
      <StandingsSection rows={standingsRows(teams, standings, result.champions)} />
      <NightMatches teams={teams} matches={matches} plannedMatches={matches.length} />
      {elo.length > 0 ? (
        <ListGroup title="Variação de ELO">
          {elo.map(({ before, after, delta, ...player }) => (
            <EloChangeRow
              key={player.id}
              name={displayName(player)}
              initials={initialsOf(displayName(player))}
              photo={player.avatarUrl ?? undefined}
              before={before}
              after={after}
              delta={delta}
              self={player.isMe}
            />
          ))}
        </ListGroup>
      ) : null}
    </>
  )
}

export function championsOf(teams: readonly SessionTeam[], { champions }: Pick<SessionResult, "champions">): SessionTeam[] {
  return champions.flatMap((championId) => teams.filter(({ id }) => id === championId))
}
