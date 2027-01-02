"use client"

import type { HallOfFame } from "@meujogo/shared"
import { ChampionCard } from "@meujogo/ui/components/mj/champion-card"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { seasonTitle } from "../group-shell/season-title"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { SeasonSelect } from "../seasons/season-select"
import { hallOfFameQuery } from "../seasons/season-queries"
import { StaleNotice } from "../seasons/stale-notice"
import { rereadWhileOpen, useAskedSeason, useSeasonRound } from "../seasons/use-season-round"
import { shortDay } from "../sessions/game-clock"
import { playerRowOf } from "../sessions/player-row-of"
import { SeasonChampions } from "./season-champions"

export function HallOfFameScreen() {
  const { group } = useCurrentGroup()

  return group ? <Hall key={group.slug} slug={group.slug} /> : null
}

function Hall({ slug }: { slug: string }) {
  const { reload: reloadAccess } = useAccess()
  const asked = useAskedSeason()
  const round = useQuery({ ...hallOfFameQuery(slug, asked), refetchInterval: rereadWhileOpen })
  const { seasons, season, error, isFetching, refetch, choose } = useSeasonRound(slug, asked, round)
  const hall = round.data?.hall

  function retry() {
    reloadAccess()
    void refetch()
  }

  return (
    <DetailScreen
      title="Hall da Fama"
      subtitle={season ? seasonTitle(season.name) : undefined}
      parentPath={tabPath(slug, "ranking")}
    >
      <div className="flex flex-1 flex-col gap-6">
        {error && hall ? <StaleNotice isRetrying={isFetching} onRetry={retry} /> : null}
        {seasons && season && seasons.length > 1 ? (
          <SeasonSelect seasons={seasons} chosen={season} onChoose={choose} />
        ) : null}
        {hall ? <Champions {...hall} readAt={round.dataUpdatedAt} /> : error ? <LoadError onRetry={retry} /> : <HallLoading />}
      </div>
    </DetailScreen>
  )
}

function Champions({ seasonChampions, sessions, readAt }: HallOfFame & { readAt: number }) {
  return (
    <>
      {seasonChampions && seasonChampions.length > 0 ? <SeasonChampions champions={seasonChampions} /> : null}
      {sessions.length === 0 ? <EmptyScreen title="Nenhum campeão ainda nesta temporada." /> : null}
      {sessions.map(({ id, startsAt, champions, championPhotoUrl }) => (
        <ChampionCard
          key={id}
          date={shortDay(startsAt)}
          photo={championPhotoUrl}
          readAt={readAt}
          teams={champions.map(({ team, players }) => ({
            id: team.id,
            name: team.name,
            hex: team.colorHex,
            players: players.map((player) => ({ id: player.id, ...playerRowOf(player) })),
          }))}
        />
      ))}
    </>
  )
}

function HallLoading() {
  return (
    <div role="status" aria-label="Carregando o Hall da Fama" className="flex flex-col gap-6">
      <Skeleton className="h-96 rounded-xl" />
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}
