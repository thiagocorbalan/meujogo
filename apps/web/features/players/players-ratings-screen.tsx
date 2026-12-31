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
import { Input } from "@meujogo/ui/components/ui/input"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { unratedPlayersQuery } from "../sessions/closing-queries"
import { displayName, matchesSearch } from "./player-names"
import { isPlayerRemoved, playerAttributesQuery, statusOf, useAttributesCleanup, useRatePlayers } from "./player-queries"
import { PlayersMessage } from "./players-message"
import { countTouched, forgetSaved, ratingsToSave, touch, type RatingBoard } from "./rating-board"
import { useRatingBoard } from "./use-rating-board"

type Filter = "all" | "unrated" | "last-session"

export function PlayersRatingsScreen() {
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? <GroupRatings group={group} email={signedIn.account.email} /> : null
}

function GroupRatings({ group, email }: { group: GroupSummary; email: string }) {
  const { slug, role } = group
  const { reload: reloadAccess } = useAccess()
  const [wasRefused, setWasRefused] = useState(false)
  const [isSessionOver, setIsSessionOver] = useState(false)
  const canRate = isAdminRole(role) && !wasRefused
  const {
    data,
    error: loadError,
    refetch,
  } = useQuery({
    ...playerAttributesQuery(slug),
    // Another refusal of the session would take the screen away before the person signs in again.
    enabled: canRate && !isSessionOver,
  })
  const save = useRatePlayers(slug, email)
  // A second tap can come before the screen is drawn again.
  const isSending = useRef(false)
  const { board, setBoard, wereMarksLost } = useRatingBoard({
    groupId: group.id,
    email,
    canRate,
    players: data?.players,
    isSaving: save.isPending,
  })
  const touchedCount = countTouched(board)
  const guard = useLeaveGuard(touchedCount > 0)
  const [wasEmptySave, setWasEmptySave] = useState(false)
  const [search, setSearch] = useState("")
  const params = useSearchParams()
  const sessionId = params.get("session")
  const lastSession = useQuery({
    ...unratedPlayersQuery(slug, sessionId ?? ""),
    enabled: sessionId !== null && canRate && !isSessionOver,
  })
  const hasSession = lastSession.data !== undefined
  const filter = filterOf(params.get("filter"), hasSession)
  const isFilterLoading = sessionId !== null && params.get("filter") === "last-session" && lastSession.isPending
  const rate = useCallback(
    (id: string, values: AttributeValues) => setBoard((current) => touch(current, id, values)),
    [setBoard]
  )
  useAttributesCleanup(group, canRate)

  // The API knows of a lost role before the access is read again.
  if (!wasRefused && [save.error, loadError].some((error) => statusOf(error) === 403)) setWasRefused(true)

  const listPath = `/g/${slug}/manage/players`
  if (!canRate) {
    return (
      <DetailScreen title="Atributos de jogo" parentPath={listPath}>
        <PlayersMessage
          description={wereMarksLost ? "O que você marcou não foi salvo." : undefined}
          action={<PlayersLink path={listPath} />}
          isAlert={wereMarksLost}
        >
          Só quem é admin avalia os atributos.
        </PlayersMessage>
      </DetailScreen>
    )
  }

  const { players, touched, missing } = board
  const unrated = players.filter(isUnrated)
  const playedIds = new Set(lastSession.data?.players.map(({ id }) => id))
  const unratedOfSession = unrated.filter(({ id }) => playedIds.has(id))
  const filtered = { all: players, unrated, "last-session": unratedOfSession }[filter]
  const found = filtered.filter((player) => matchesSearch(player, search))
  const hiddenCount = touchedCount - found.filter(({ id }) => touched.has(id)).length
  const hasBoard = data !== undefined && (players.length > 0 || missing.length > 0)

  function submit() {
    if (isSending.current) return
    const ratings = ratingsToSave(board)
    setWasEmptySave(ratings.length === 0)
    if (ratings.length === 0) return
    isSending.current = true
    save.mutate(ratings, {
      onSuccess: () => {
        setIsSessionOver(false)
        setBoard((current) => forgetSaved(current, ratings))
        const news = ratings.length === 1 ? "1 jogador avaliado." : `${String(ratings.length)} jogadores avaliados.`
        toast.success(touchedCount > ratings.length ? `${news} Salve de novo para gravar o que falta.` : news)
      },
      onError: (error) => {
        const status = statusOf(error)
        if (status !== null) setIsSessionOver(status === 401)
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
        unrated.length > 0 ? (
          <>
            <span className="font-num font-semibold">{unrated.length}</span> sem avaliação
          </>
        ) : undefined
      }
      parentPath={listPath}
      onLeave={guard.onLeave}
      footer={
        hasBoard ? (
          <ActionBar>
            <SaveNotice board={board} error={save.error} wasEmptySave={wasEmptySave && touchedCount === 0} />
            <TouchedCount count={touchedCount} hiddenCount={hiddenCount} />
            <SaveButton isSaving={save.isPending} onClick={submit}>
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {!data || isFilterLoading ? (
        loadError && !data ? (
          <LoadError onRetry={retry} />
        ) : (
          <RatingsLoading />
        )
      ) : players.length === 0 ? (
        <PlayersMessage
          icon="group"
          description="Quem joga na linha aparece aqui depois do cadastro."
          action={<PlayersLink path={listPath} />}
        >
          Ninguém para avaliar ainda.
        </PlayersMessage>
      ) : (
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
                { value: "unrated", label: "Sem avaliação", count: unrated.length },
                ...(hasSession
                  ? [{ value: "last-session" as const, label: "Jogaram na última sessão", count: unratedOfSession.length }]
                  : []),
              ]}
              value={filter}
              onChange={writeFilter}
            />
          </div>
          {found.length > 0 ? (
            <RatingRows players={found} touched={touched} onRate={rate} isLocked={save.isPending} />
          ) : (
            <PlayersMessage>
              {filtered.length === 0 ? "Todo mundo já foi avaliado." : "Ninguém com esse nome."}
            </PlayersMessage>
          )}
        </div>
      )}
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

type RatingRowsProps = Pick<RatingBoard, "players" | "touched"> & {
  onRate: (id: string, values: AttributeValues) => void
  isLocked: boolean
}

function RatingRows({ players, touched, onRate, isLocked }: RatingRowsProps) {
  return (
    // The margins keep the focused level clear of the header and of the action bar, which stay over the list.
    <ListGroup aria-label="Jogadores para avaliar" className="[&_button]:scroll-mt-20 [&_button]:scroll-mb-40">
      {players.map((player) => (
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
  )
}

/** Also counts the marked players that the filter or the search hides, because they are saved too. */
function TouchedCount({ count, hiddenCount }: { count: number; hiddenCount: number }) {
  return (
    <p role="status" className="text-center text-sm font-semibold text-foreground">
      {count === 0 ? (
        "Ninguém marcado ainda"
      ) : (
        <>
          <span className="font-num text-base">{count}</span> {count === 1 ? "jogador" : "jogadores"} para salvar
        </>
      )}
      {hiddenCount > 0 ? (
        <>
          , <span className="font-num text-base">{hiddenCount}</span>{" "}
          {hiddenCount === 1 ? "não aparece agora" : "não aparecem agora"}
        </>
      ) : null}
    </p>
  )
}

type SaveNoticeProps = {
  board: RatingBoard
  error: Error | null
  wasEmptySave: boolean
}

function SaveNotice({ board, error, wasEmptySave }: SaveNoticeProps) {
  const isSomeoneGone = statusOf(error) === 404 || isPlayerRemoved(error)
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

/** One that cannot be used, or read, shows everybody. */
function filterOf(asked: string | null, hasSession: boolean): Filter {
  if (asked === "unrated" || (asked === "last-session" && hasSession)) return asked
  return "all"
}

/** In the address, so that a link opens the list already filtered. */
function writeFilter(filter: Filter): void {
  const params = new URLSearchParams(window.location.search)
  params.set("filter", filter)
  window.history.replaceState(null, "", `?${params.toString()}`)
}

function missingText(missing: readonly PlayerWithAttributes[]): string {
  const [first, second, ...others] = missing.map(displayName)
  if (!second) return `${first ?? ""} saiu da lista, e essa avaliação não vai ser salva.`
  const names = others.length > 0 ? `${first ?? ""} e mais ${String(others.length + 1)}` : `${first ?? ""} e ${second}`
  return `${names} saíram da lista, e essas avaliações não vão ser salvas.`
}
