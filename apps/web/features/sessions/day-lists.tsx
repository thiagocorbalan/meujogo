import { useEffect, useRef, type ReactNode } from "react"
import type { ChampionTeam, DayRanking, Session, SessionTeam } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { RankingRow } from "@meujogo/ui/components/mj/ranking-row"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Button } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import { focusTitle } from "../navigation/focus-title"
import { dayRankingQuery } from "./day-ranking-queries"
import { matchesText, penaltiesText, pluralOf, scorerText } from "./day-ranking-texts"
import { DayTitles } from "./day-titles"
import { playerRowOf } from "./player-row-of"

type DayListsProps = {
  slug: string
  session: Session
  /** Over who played for the champion. */
  championPhoto?: ReactNode
}

/** Who did what in the night. What was read stays on the screen when it cannot be read again. */
export function DayLists({ slug, session, championPhoto }: DayListsProps) {
  const { data: ranking, isError, refetch } = useQuery(dayRankingQuery(slug, session.id))
  useFocusAfterFailure(ranking === undefined && isError)

  if (ranking) return <Lists ranking={ranking} teams={session.teams} championPhoto={championPhoto} />
  if (isError) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorMessage>Não deu para carregar os números da noite.</ErrorMessage>
        <Button variant="secondary" onClick={() => void refetch()}>
          Tentar de novo
        </Button>
      </div>
    )
  }
  return (
    <div role="status" aria-label="Carregando os números da noite" className="flex flex-col gap-2">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  )
}

/** The button that tried again goes away with the failure, and would take the focus with it. */
function useFocusAfterFailure(hasFailed: boolean): void {
  const hadFailed = useRef(hasFailed)
  useEffect(() => {
    if (hadFailed.current && !hasFailed && document.activeElement === document.body) focusTitle()
    hadFailed.current = hasFailed
  }, [hasFailed])
}

type ListsProps = Pick<DayListsProps, "championPhoto"> & { ranking: DayRanking; teams: readonly SessionTeam[] }

function Lists({ ranking: { scorers, assists, penalties, ownGoals, champions, titles }, teams, championPhoto }: ListsProps) {
  return (
    <>
      <DayTitles titles={titles} />
      {scorers.length > 0 ? (
        <ListGroup title="Artilharia">
          {scorers.map(({ player, position, goals, ...numbers }) => (
            <RankingRow
              key={player.id}
              {...playerRowOf(player)}
              position={position}
              meta={scorerText(numbers)}
              value={goals}
              unit={pluralOf(goals, "gol")}
            />
          ))}
        </ListGroup>
      ) : null}
      {assists.length > 0 ? (
        <ListGroup title="Assistências">
          {assists.map(({ player, position, assists: count, ...numbers }) => (
            <RankingRow
              key={player.id}
              {...playerRowOf(player)}
              position={position}
              meta={matchesText(numbers)}
              value={count}
              unit={pluralOf(count, "assistência")}
            />
          ))}
        </ListGroup>
      ) : null}
      {penalties.length > 0 ? (
        <ListGroup title="Pênaltis">
          {penalties.map(({ player, ...numbers }) => (
            <RankingRow key={player.id} {...playerRowOf(player)} meta={penaltiesText(numbers)} />
          ))}
        </ListGroup>
      ) : null}
      {ownGoals.length > 0 ? (
        <ListGroup title="Gols contra">
          {ownGoals.map(({ player, ownGoals: count }) => (
            <RankingRow
              key={player.id}
              {...playerRowOf(player)}
              value={count}
              unit={count === 1 ? "gol contra" : "gols contra"}
            />
          ))}
        </ListGroup>
      ) : null}
      <Champions champions={champions} teams={teams} photo={championPhoto} />
    </>
  )
}

type ChampionsProps = { champions: readonly ChampionTeam[]; teams: readonly SessionTeam[]; photo: ReactNode }

function Champions({ champions, teams, photo }: ChampionsProps) {
  const withPlayers = champions.filter(({ players }) => players.length > 0)
  if (withPlayers.length === 0 && !photo) return null
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle title="Campeões" />
      {photo}
      {withPlayers.map(({ teamId, players }) => (
        <ChampionPlayers key={teamId} team={teams.find(({ id }) => id === teamId)} players={players} />
      ))}
    </section>
  )
}

/** Everybody who played for the team, also in a single match. */
function ChampionPlayers({ team, players }: { team: SessionTeam | undefined; players: ChampionTeam["players"] }) {
  return (
    <div className="flex flex-col gap-1">
      {team ? (
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Vest hex={team.colorHex} />
          <span className="min-w-0 wrap-anywhere">{team.name}</span>
        </h3>
      ) : null}
      <ListGroup aria-label={team?.name}>
        {players.map((player) => {
          const { name, initials, photo, self } = playerRowOf(player)
          return (
            <ListRow
              key={player.id}
              height="auto"
              self={self}
              start={<PlayerAvatar initials={initials} photo={photo} champion />}
              title={name}
              meta={self ? "Você" : undefined}
            />
          )
        })}
      </ListGroup>
    </div>
  )
}
