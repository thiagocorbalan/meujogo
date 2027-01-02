import type { RefObject } from "react"
import type { GroupRole, Session, SessionResult } from "@meujogo/shared"
import { ChampionHero } from "@meujogo/ui/components/mj/champion-hero"
import { EloChangeRow } from "@meujogo/ui/components/mj/elo-change-row"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"
import { championsText } from "./closing-texts"
import { NightMatches } from "./night"
import { championsOf, standingsRows } from "./standings-rows"
import { StandingsSection } from "./standings-section"
import { WhenAndWhere } from "./when-and-where"

type ClosedSummaryProps = {
  slug: string
  role: GroupRole
  session: Session
  result: SessionResult
  /** What takes the focus of who closed the session. */
  championRef?: RefObject<HTMLElement | null>
}

/** How a session ended, as it was saved. */
export function ClosedSummary({ slug, role, session, result, championRef }: ClosedSummaryProps) {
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
      <NightMatches slug={slug} role={role} {...session} plannedMatches={matches.length} />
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
