"use client"

import { useState } from "react"
import type { GroupSummary, Season, SeasonRanking } from "@meujogo/shared"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerStandingsTable, type PlayerStanding } from "@meujogo/ui/components/mj/player-standings-table"
import { SwitchField } from "@meujogo/ui/components/mj/switch-field"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useAccess } from "../access/access-query"
import { Panel } from "../forms/panel"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { seasonTitle } from "../group-shell/season-title"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { displayName } from "../players/player-names"
import { closeSeasonPath } from "./season-paths"
import { seasonRankingQuery } from "./season-queries"
import { SeasonSelect } from "./season-select"
import { seasonInText, sessionsText } from "./season-texts"
import { StaleNotice } from "./stale-notice"
import { rereadEvery, useChosenSeason } from "./use-chosen-season"

export function RankingTab() {
  const { group } = useCurrentGroup()

  return group ? <GroupRanking key={group.slug} group={group} /> : null
}

function GroupRanking({ group: { slug, role } }: { group: GroupSummary }) {
  const { reload: reloadAccess } = useAccess()
  const [includeGuests, setIncludeGuests] = useState(false)
  const { seasons, season, choose } = useChosenSeason(slug)
  const ranking = useQuery({
    ...seasonRankingQuery(slug, { seasonId: season?.id ?? "", includeGuests }),
    enabled: season !== undefined,
    // One that was never read has an error with a button in its place, which a new try would take away.
    refetchInterval: ({ state }) => state.data !== undefined && rereadEvery(season),
  })
  const failed = [seasons, ranking].filter(({ error }) => error !== null)
  const isOld = failed.length > 0 && ranking.data !== undefined

  function retry() {
    reloadAccess()
    for (const { refetch } of failed) void refetch()
  }

  if (!seasons.data || !season) {
    return seasons.error ? <LoadError onRetry={retry} /> : <RankingLoading />
  }
  return (
    <div className="flex flex-1 flex-col gap-6">
      {isOld ? <StaleNotice isRetrying={failed.some(({ isFetching }) => isFetching)} onRetry={retry} /> : null}
      <Panel>
        {seasons.data.length > 1 ? <SeasonSelect seasons={seasons.data} chosen={season} onChoose={choose} /> : null}
        <SwitchField label="Incluir convidados" isOn={includeGuests} onChange={setIncludeGuests} />
      </Panel>
      {ranking.data ? (
        <Standings season={season} ranking={ranking.data} />
      ) : ranking.error ? (
        <LoadError onRetry={retry} />
      ) : (
        <RankingLoading />
      )}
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
        <SectionTitle
          title={seasonTitle(season.name)}
          action={
            <span className="font-medium whitespace-nowrap text-muted-foreground">{sessionsText(season.closedSessions)}</span>
          }
        />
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
