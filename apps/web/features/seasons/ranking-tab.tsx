"use client"

import { useState } from "react"
import type { GroupSummary, Season, SeasonRanking } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerStandingsTable, type PlayerStanding } from "@meujogo/ui/components/mj/player-standings-table"
import { SwitchField } from "@meujogo/ui/components/mj/switch-field"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import Link from "next/link"
import { useAccess } from "../access/access-query"
import { Panel } from "../forms/panel"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { seasonTitle } from "../group-shell/season-title"
import { TabMeta, TabMetaLoading } from "../group-shell/tab-meta"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { displayName } from "../players/player-names"
import { closeSeasonPath, hallOfFamePath } from "./season-paths"
import { SeasonSelect } from "./season-select"
import { seasonInText, sessionsText } from "./season-texts"
import { StaleNotice } from "./stale-notice"
import { useSeasonRanking } from "./use-season-ranking"

export function RankingTab() {
  const { group } = useCurrentGroup()

  return group ? <GroupRanking key={group.slug} group={group} /> : null
}

function GroupRanking({ group: { slug, role } }: { group: GroupSummary }) {
  const { reload: reloadAccess } = useAccess()
  const [includeGuests, setIncludeGuests] = useState(false)
  const { seasons, season, ranking, choose, error, isStale, isFetching, refetch } = useSeasonRanking(slug, includeGuests)

  function retry() {
    reloadAccess()
    void refetch()
  }

  if (!seasons || !season) {
    if (error) return <LoadError onRetry={retry} />
    return (
      <>
        <TabMeta>
          <TabMetaLoading />
        </TabMeta>
        <RankingLoading />
      </>
    )
  }
  return (
    <div className="flex flex-1 flex-col gap-6">
      <TabMeta>
        {/* The total only with the table of the same read. */}
        {ranking ? `${seasonTitle(season.name)} · ${sessionsText(season.closedSessions)}` : seasonTitle(season.name)}
      </TabMeta>
      {isStale && ranking ? <StaleNotice isRetrying={isFetching} onRetry={retry} /> : null}
      <Panel>
        {seasons.length > 1 ? <SeasonSelect seasons={seasons} chosen={season} onChoose={choose} /> : null}
        <SwitchField label="Incluir convidados" isOn={includeGuests} onChange={setIncludeGuests} />
      </Panel>
      {ranking ? (
        <Standings season={season} ranking={ranking} />
      ) : error ? (
        <LoadError onRetry={retry} />
      ) : (
        <RankingLoading />
      )}
      <ListGroup>
        <ListRow
          start={<Icon path={iconPath("trophy")} className="size-5 text-ink" />}
          title="Hall da Fama"
          chevron
          href={hallOfFamePath(slug, season)}
          linkComponent={Link}
        />
      </ListGroup>
      {isAdminRole(role) && season.status === "open" ? (
        <Link href={closeSeasonPath(slug)} className={buttonVariants({ variant: "ghost" })}>
          Encerrar a temporada
        </Link>
      ) : null}
    </div>
  )
}

function Standings({ season, ranking: { standings, champions } }: { season: Season; ranking: SeasonRanking }) {
  if (standings.length === 0) {
    return (
      <EmptyScreen
        title={season.closedSessions === 0 ? "Nenhum jogo nesta temporada ainda." : "Ninguém nesta classificação."}
      />
    )
  }
  const players = standings.map(({ player, matches, ...numbers }): PlayerStanding => {
    const name = displayName(player)
    return {
      ...numbers,
      id: player.id,
      name,
      initials: initialsOf(name),
      photo: player.avatarUrl ?? undefined,
      played: matches,
      crown: crownOf(numbers.position, champions?.includes(player.id)),
      self: player.isMe,
    }
  })
  const own = players.find(({ self }) => self)

  return (
    <>
      {own ? <OwnPlace {...own} /> : null}
      <section className="flex flex-col gap-2">
        <SectionTitle title="Classificação" />
        <PlayerStandingsTable label={`Classificação da ${seasonInText(season.name)}`} players={players} />
      </section>
    </>
  )
}

/** Until the season is closed there is no champion, only who leads. */
function crownOf(position: number, isChampion: boolean | undefined): PlayerStanding["crown"] {
  if (isChampion === undefined) return position === 1 ? "leader" : undefined
  return isChampion ? "champion" : undefined
}

function OwnPlace({ position, points, pointsRate }: PlayerStanding) {
  return (
    <Hero pattern="rhythm">
      <div>
        <HeroNumber
          value={<span className={position === 1 ? "text-gold" : undefined}>{position}º</span>}
          label="na temporada"
        />
        <p className="mt-1 text-sm text-white/80">
          {points} {points === 1 ? "pt" : "pts"} · {Math.round(pointsRate * 100)}% de aproveitamento
        </p>
      </div>
    </Hero>
  )
}

function RankingLoading() {
  return (
    <div role="status" aria-label="Carregando a classificação" className="flex flex-col gap-2">
      <Skeleton className="h-5 w-36" />
      <div className="flex flex-col rounded-xl bg-surface">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex h-row items-center gap-3 px-4">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  )
}
