"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import type { GroupSummary, PlayerWithAttributes } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import type { AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { PlayerRatingRow } from "@meujogo/ui/components/mj/player-rating-row"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { Input } from "@meujogo/ui/components/ui/input"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { ApiError } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { displayName, matchesSearch } from "./player-names"
import { playerAttributesQuery, useRatePlayers } from "./player-queries"
import {
  countTouched,
  EMPTY_BOARD,
  forgetSaved,
  ratingsToSave,
  receive,
  touch,
  type RatingBoard,
} from "./rating-board"

type Filter = "all" | "unrated"

export function PlayersRatingsScreen() {
  const { group } = useCurrentGroup()

  return group ? <GroupRatings group={group} /> : null
}

function GroupRatings({ group: { slug, role } }: { group: GroupSummary }) {
  const canManage = isAdminRole(role)
  const { reload: reloadAccess } = useAccess()
  const { data, error: loadError, refetch } = useQuery({ ...playerAttributesQuery(slug), enabled: canManage })
  const save = useRatePlayers(slug)
  // A second tap can come before the screen is drawn again.
  const isSending = useRef(false)
  const [board, setBoard] = useState(EMPTY_BOARD)
  const [wasEmptySave, setWasEmptySave] = useState(false)
  const rate = useCallback(
    (id: string, values: AttributeValues) => setBoard((current) => touch(current, id, values)),
    []
  )

  if (data && data.players !== board.source) setBoard(receive(board, data.players))

  const listPath = `/g/${slug}/manage/players`
  const touchedCount = countTouched(board)
  const unratedCount = board.players.filter(isUnrated).length
  const hasBoard = data !== undefined && (board.players.length > 0 || board.missing.length > 0)

  if (!canManage && board.touched.size === 0) {
    return (
      <DetailScreen title="Atributos de jogo" parentPath={listPath}>
        <Message action={<PlayersLink path={listPath} />}>Só quem é admin avalia os atributos.</Message>
      </DetailScreen>
    )
  }

  function submit() {
    if (isSending.current) return
    const ratings = ratingsToSave(board)
    setWasEmptySave(ratings.length === 0)
    if (ratings.length === 0) return
    isSending.current = true
    save.mutate(ratings, {
      onSuccess: () => {
        setBoard((current) => forgetSaved(current, ratings))
        const news = ratings.length === 1 ? "1 jogador avaliado." : `${String(ratings.length)} jogadores avaliados.`
        toast.success(touchedCount > ratings.length ? `${news} Salve de novo para gravar o que falta.` : news)
      },
      onSettled: () => {
        isSending.current = false
      },
    })
  }

  function retry() {
    reloadAccess()
    void refetch()
  }

  return (
    <DetailScreen
      title="Atributos de jogo"
      subtitle={
        unratedCount > 0 ? (
          <>
            <span className="font-num font-semibold">{unratedCount}</span> sem avaliação
          </>
        ) : undefined
      }
      parentPath={listPath}
      footer={
        hasBoard ? (
          <ActionBar>
            <SaveNotice
              board={board}
              canManage={canManage}
              error={save.error}
              wasEmptySave={wasEmptySave && touchedCount === 0}
            />
            <p role="status" className="text-center text-sm font-semibold text-foreground">
              {touchedCount === 0 ? (
                "Ninguém marcado ainda"
              ) : (
                <>
                  <span className="font-num text-base">{touchedCount}</span>{" "}
                  {touchedCount === 1 ? "jogador" : "jogadores"} para salvar
                </>
              )}
            </p>
            <SaveButton isSaving={save.isPending} disabled={!canManage} onClick={submit}>
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {!data ? (
        loadError ? (
          <LoadError onRetry={retry} />
        ) : (
          <RatingsLoading />
        )
      ) : board.players.length === 0 ? (
        <Message action={<PlayersLink path={listPath} />}>Ninguém para avaliar ainda.</Message>
      ) : (
        <Ratings board={board} unratedCount={unratedCount} onRate={rate} isLocked={save.isPending || !canManage} />
      )}
    </DetailScreen>
  )
}

type RatingsProps = {
  board: RatingBoard
  unratedCount: number
  onRate: (id: string, values: AttributeValues) => void
  isLocked: boolean
}

function Ratings({ board: { players, touched }, unratedCount, onRate, isLocked }: RatingsProps) {
  const filter: Filter = useSearchParams().get("filter") === "unrated" ? "unrated" : "all"
  const [search, setSearch] = useState("")
  const filtered = filter === "unrated" ? players.filter(isUnrated) : players
  const found = filtered.filter((player) => matchesSearch(player, search))

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>Só você e os admins veem isso. Vale para os próximos sorteios.</p>
        <p>Se o nível marcado já está certo, toque nele para confirmar.</p>
      </div>
      <div className="flex flex-col gap-3">
        <Input
          type="search"
          icon={iconPath("search")}
          aria-label="Buscar jogador"
          placeholder="Buscar jogador"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="bg-surface"
        />
        <FilterPills<Filter>
          label="Filtrar jogadores"
          options={[
            { value: "all", label: "Todos" },
            { value: "unrated", label: "Não avaliados", count: unratedCount },
          ]}
          value={filter}
          onChange={writeFilter}
        />
      </div>
      {found.length > 0 ? (
        // The margins keep the focused level clear of the header and of the action bar, which stay over the list.
        <ListGroup aria-label="Jogadores para avaliar" className="[&_button]:scroll-mt-20 [&_button]:scroll-mb-40">
          {found.map((player) => (
            <PlayerRatingRow
              key={player.id}
              id={player.id}
              name={displayName(player)}
              initials={initialsOf(displayName(player))}
              photo={player.avatarUrl ?? undefined}
              value={touched.get(player.id) ?? player}
              status={touched.has(player.id) ? "to-save" : isUnrated(player) ? "unrated" : "rated"}
              onRate={onRate}
              disabled={isLocked}
            />
          ))}
        </ListGroup>
      ) : (
        <Message>{filtered.length === 0 ? "Todo mundo já foi avaliado." : "Ninguém com esse nome."}</Message>
      )}
    </div>
  )
}

type SaveNoticeProps = {
  board: RatingBoard
  canManage: boolean
  error: Error | null
  wasEmptySave: boolean
}

function SaveNotice({ board, canManage, error, wasEmptySave }: SaveNoticeProps) {
  if (!canManage) {
    return (
      <ErrorMessage>Você não é mais admin. O que você marcou continua aqui, mas só um admin pode salvar.</ErrorMessage>
    )
  }

  const isSomeoneGone = error instanceof ApiError && error.status === 404
  const canSaveOthers = isSomeoneGone && countTouched(board) > 0
  return (
    <>
      {board.missing.length > 0 ? (
        <Warning>
          {missingText(board.missing)}
          {canSaveOthers ? " Salve de novo para gravar os outros." : ""}
        </Warning>
      ) : isSomeoneGone ? (
        <ErrorMessage>
          Alguém que você marcou não está mais no grupo, e a lista não atualizou. Tenta salvar de novo.
        </ErrorMessage>
      ) : null}
      {error && !isSomeoneGone ? <SaveFailure error={error} /> : null}
      {wasEmptySave ? <Warning>Toque no nível de pelo menos um jogador para salvar.</Warning> : null}
    </>
  )
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm font-semibold text-foreground">
      <Icon path={iconPath("warning")} className="mt-px size-[18px] shrink-0 text-ink" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  )
}

function Message({ action, children }: { action?: ReactNode; children: string }) {
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        <EmptyTitle>{children}</EmptyTitle>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}

function PlayersLink({ path }: { path: string }) {
  return (
    <Link href={path} className={buttonVariants()}>
      Ver jogadores
    </Link>
  )
}

function RatingsLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-input rounded-lg" />
        <Skeleton className="h-10 w-64 rounded-full" />
      </div>
      <div className="flex flex-col gap-8 rounded-xl bg-surface p-4">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-10 rounded-full" />
            <Skeleton className="h-10 rounded-full" />
            <Skeleton className="h-10 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

function isUnrated({ attributesRatedAt }: PlayerWithAttributes): boolean {
  return attributesRatedAt === null
}

/** In the address, so that a link opens the list already filtered. */
function writeFilter(filter: Filter): void {
  const params = new URLSearchParams(window.location.search)
  params.set("filter", filter)
  window.history.replaceState(null, "", `?${params.toString()}`)
}

function missingText(missing: readonly PlayerWithAttributes[]): string {
  const [first, second, ...others] = missing.map(displayName)
  if (!second) return `${first ?? ""} saiu da lista e não vai ser salvo.`
  const names = others.length > 0 ? `${first ?? ""} e mais ${String(others.length + 1)}` : `${first ?? ""} e ${second}`
  return `${names} saíram da lista e não vão ser salvos.`
}
