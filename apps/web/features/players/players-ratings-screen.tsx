"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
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
import { BehindModals } from "../../lib/behind-modals"
import { SettledArea } from "../../lib/settled-area"
import { useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { displayName, matchesSearch } from "./player-names"
import { isPlayerRemoved, playerAttributesQuery, statusOf, useAttributesCleanup, useRatePlayers } from "./player-queries"
import { PlayersMessage } from "./players-message"
import { countTouched, forgetSaved, ratingsToSave, touch, type RatingBoard } from "./rating-board"
import { useRatingBoard } from "./use-rating-board"
import { isUnrated, useRatingFilter, type RatingFilter } from "./use-rating-filter"

export function PlayersRatingsScreen() {
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? <GroupRatings group={group} accountId={signedIn.account.id} /> : null
}

function GroupRatings({ group, accountId }: { group: GroupSummary; accountId: string }) {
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
  const save = useRatePlayers(slug, accountId)
  // A second tap can come before the screen is drawn again.
  const isSending = useRef(false)
  const { board, setBoard, wereMarksLost } = useRatingBoard({
    groupId: group.id,
    accountId,
    canRate,
    players: data?.players,
    isSaving: save.isPending,
  })
  const touchedCount = countTouched(board)
  const guard = useLeaveGuard(touchedCount > 0)
  const [wasEmptySave, setWasEmptySave] = useState(false)
  const [search, setSearch] = useState("")
  const filtering = useRatingFilter({ slug, players: board.players, canRead: canRate && !isSessionOver })
  const rate = useCallback(
    (id: string, values: AttributeValues) => setBoard((current) => touch(current, id, values)),
    [setBoard]
  )
  useAttributesCleanup(group, canRate)

  // The API knows of a lost role before the access is read again.
  if (!wasRefused && [save.error, loadError].some((error) => statusOf(error) === 403)) setWasRefused(true)

  const listPath = `/g/${slug}/manage/players`
  if (!canRate) return <OnlyAdminRates listPath={listPath} wereMarksLost={wereMarksLost} />

  const { players, touched, missing } = board
  const found = filtering.filtered.filter((player) => matchesSearch(player, search))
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

  const shown = shownOf({
    hasList: data !== undefined,
    hasFailed: loadError !== null,
    isFilterLoading: filtering.isLoading,
    isEmpty: players.length === 0,
  })

  return (
    <BehindModals>
      <DetailScreen
        title="Atributos de jogo"
        subtitle={
          filtering.unratedCount > 0 ? (
            <>
              <span className="font-num font-semibold">{filtering.unratedCount}</span> sem avaliação
            </>
          ) : undefined
        }
        parentPath={listPath}
        onLeave={guard.onLeave}
        footer={
          hasBoard ? (
            <SettledArea content={shown} className="contents">
              <ActionBar>
                <SaveNotice board={board} error={save.error} wasEmptySave={wasEmptySave && touchedCount === 0} />
                <TouchedCount count={touchedCount} hiddenCount={hiddenCount} />
                <SaveButton isSaving={save.isPending} onClick={submit}>
                  Salvar
                </SaveButton>
              </ActionBar>
            </SettledArea>
          ) : undefined
        }
      >
        <SettledArea content={shown} className="contents">
          {shown === "loading" ? <RatingsLoading /> : null}
          {shown === "failure" ? <LoadError onRetry={retry} /> : null}
          {shown === "nobody" ? <NobodyToRate listPath={listPath} /> : null}
          {shown === "list" ? (
            <RatingList
              filtering={filtering}
              search={search}
              onSearch={setSearch}
              found={found}
              touched={touched}
              onRate={rate}
              isLocked={save.isPending}
            />
          ) : null}
        </SettledArea>
        <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
      </DetailScreen>
    </BehindModals>
  )
}

type ListState = { hasList: boolean; hasFailed: boolean; isFilterLoading: boolean; isEmpty: boolean }

function shownOf({ hasList, hasFailed, isFilterLoading, isEmpty }: ListState) {
  if (!hasList) return hasFailed ? "failure" : "loading"
  if (isFilterLoading) return "loading"
  return isEmpty ? "nobody" : "list"
}

function OnlyAdminRates({ listPath, wereMarksLost }: { listPath: string; wereMarksLost: boolean }) {
  return (
    <DetailScreen title="Atributos de jogo" parentPath={listPath}>
      <SettledArea className="contents">
        <PlayersMessage
          description={wereMarksLost ? "O que você marcou não foi salvo." : undefined}
          action={<PlayersLink path={listPath} />}
          isAlert={wereMarksLost}
        >
          Só quem é admin avalia os atributos.
        </PlayersMessage>
      </SettledArea>
    </DetailScreen>
  )
}

function NobodyToRate({ listPath }: { listPath: string }) {
  return (
    <PlayersMessage
      icon="group"
      description="Quem joga na linha aparece aqui depois do cadastro."
      action={<PlayersLink path={listPath} />}
    >
      Ninguém para avaliar ainda.
    </PlayersMessage>
  )
}

type RatingListProps = Omit<RatingRowsProps, "players"> & {
  filtering: ReturnType<typeof useRatingFilter>
  search: string
  onSearch: (search: string) => void
  /** What the filter and the search leave. */
  found: RatingRowsProps["players"]
}

function RatingList({ filtering, search, onSearch, found, ...rows }: RatingListProps) {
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
          onChange={(event) => onSearch(event.target.value)}
          className="bg-surface"
        />
        <FilterPills<RatingFilter>
          label="Filtrar jogadores"
          options={filtering.options}
          value={filtering.filter}
          onChange={filtering.choose}
        />
      </div>
      <SettledArea content={filtering.filtered.map(({ id }) => id).join(" ")} className="contents">
        {found.length > 0 ? (
          <RatingRows players={found} {...rows} />
        ) : (
          <PlayersMessage>
            {filtering.filtered.length === 0 ? "Todo mundo já foi avaliado." : "Ninguém com esse nome."}
          </PlayersMessage>
        )}
      </SettledArea>
    </div>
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

function missingText(missing: readonly PlayerWithAttributes[]): string {
  const [first, second, ...others] = missing.map(displayName)
  if (!second) return `${first ?? ""} saiu da lista, e essa avaliação não vai ser salva.`
  const names = others.length > 0 ? `${first ?? ""} e mais ${String(others.length + 1)}` : `${first ?? ""} e ${second}`
  return `${names} saíram da lista, e essas avaliações não vão ser salvas.`
}
