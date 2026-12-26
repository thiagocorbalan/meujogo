"use client"

import { useRef, useState, type ReactNode, type RefObject } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { GroupSummary, Player, PlayerStatus, PlayerWithAttributes } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { DetailHeader, HeaderButton } from "@meujogo/ui/components/mj/header"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Button, buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { Input } from "@meujogo/ui/components/ui/input"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { ApiError, CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { canManagePlayers, GroupUnavailable } from "./group-screen"
import { PlayerEditor } from "./player-editor"
import { displayName, matchesSearch } from "./player-names"
import { playersQuery } from "./player-queries"

const FILTERS: readonly { value: PlayerStatus; label: string; empty: string }[] = [
  { value: "active", label: "Ativos", empty: "Nenhum jogador ativo." },
  { value: "injured", label: "Lesionados", empty: "Nenhum jogador lesionado." },
  { value: "inactive", label: "Inativos", empty: "Nenhum jogador inativo." },
]

type Editing = { isOpen: boolean; player: PlayerWithAttributes | null }

export function PlayersScreen({ group }: { group: GroupSummary }) {
  const router = useRouter()
  const { reload: reloadAccess } = useAccess()
  const canManage = canManagePlayers(group)
  const { data, error, refetch } = useQuery(playersQuery(group.slug, canManage))
  const listRef = useRef<HTMLElement>(null)
  const [editing, setEditing] = useState<Editing>({ isOpen: false, player: null })

  if (error instanceof ApiError && error.status === 404) return <GroupUnavailable />

  const players = data?.players
  const activeCount = players?.filter(({ status }) => status === "active").length
  const edit = (player: PlayerWithAttributes | null) => setEditing({ isOpen: true, player })

  function retry() {
    // A role that changed also makes the list fail, because it changes what the API answers.
    reloadAccess()
    void refetch()
  }

  return (
    <div className="flex min-h-svh flex-col">
      <DetailHeader
        title="Jogadores"
        subtitle={activeCount ? <Counted count={activeCount} one="ativo" many="ativos" /> : undefined}
        onBack={() => router.push(`/g/${group.slug}/manage`)}
        action={
          canManage ? <HeaderButton icon={iconPath("add")} label="Novo jogador" onClick={() => edit(null)} /> : undefined
        }
      />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-6">
        {players ? (
          <PlayersList
            players={players}
            onEdit={canManage ? edit : undefined}
            listRef={listRef}
            whenEmpty={<NoPlayers slug={group.slug} canManage={canManage} />}
          />
        ) : error ? (
          <LoadError onRetry={retry} />
        ) : (
          <PlayersLoading />
        )}
      </main>
      {canManage ? (
        <PlayerEditor
          slug={group.slug}
          player={editing.player}
          isOpen={editing.isOpen}
          listRef={listRef}
          onClose={() => setEditing((current) => ({ ...current, isOpen: false }))}
        />
      ) : null}
    </div>
  )
}

type PlayersListProps = {
  players: readonly (Player | PlayerWithAttributes)[]
  onEdit?: (player: PlayerWithAttributes) => void
  listRef: RefObject<HTMLElement | null>
  whenEmpty: ReactNode
}

function PlayersList({ players, onEdit, listRef, whenEmpty }: PlayersListProps) {
  const [filter, setFilter] = useState(FILTERS[0])
  const [search, setSearch] = useState("")
  const withStatus = players.filter(({ status }) => status === filter.value)
  const found = withStatus
    .filter((player) => matchesSearch(player, search))
    .toSorted((one, other) => displayName(one).localeCompare(displayName(other), "pt-BR"))
  const sections = [
    { title: "Goleiros", players: found.filter(({ position }) => position === "goalkeeper") },
    { title: "Linha", players: found.filter(({ position }) => position === "outfield") },
  ].filter((section) => section.players.length > 0)

  return (
    <>
      {players.length > 0 ? (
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
          <FilterPills
            label="Filtrar jogadores"
            options={FILTERS.map(({ value, label }) => ({
              value,
              label,
              count: players.filter(({ status }) => status === value).length,
            }))}
            value={filter.value}
            onChange={(value) => setFilter(FILTERS.find((option) => option.value === value) ?? FILTERS[0])}
          />
        </div>
      ) : null}
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label="Lista de jogadores"
        className="flex flex-1 flex-col gap-6 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {sections.map((section) => (
          <ListGroup key={section.title} title={section.title}>
            {section.players.map((player) => (
              <PlayerRow
                key={player.id}
                player={player}
                onEdit={onEdit && hasAttributes(player) ? () => onEdit(player) : undefined}
              />
            ))}
          </ListGroup>
        ))}
        {players.length === 0 ? whenEmpty : null}
        {players.length > 0 && sections.length === 0 ? (
          <Message>{withStatus.length === 0 ? filter.empty : "Ninguém com esse nome."}</Message>
        ) : null}
      </section>
    </>
  )
}

function PlayerRow({ player, onEdit }: { player: Player; onEdit?: () => void }) {
  return (
    <ListRow
      height="tall"
      self={player.isMe}
      start={<PlayerAvatar initials={initialsOf(displayName(player))} photo={player.avatarUrl ?? undefined} />}
      title={displayName(player)}
      meta={
        <>
          {player.isMe ? "Você · " : null}
          {player.position === "goalkeeper" ? "Goleiro · " : null}
          ELO <span className="font-num font-semibold">{player.elo}</span>
          {player.hasAccount ? null : " · Sem conta"}
        </>
      }
      end={player.type === "guest" ? <StatusChip>Convidado</StatusChip> : undefined}
      chevron={onEdit !== undefined}
      onClick={onEdit}
    />
  )
}

function Counted({ count, one, many }: { count: number; one: string; many: string }) {
  return (
    <>
      <span className="font-num font-semibold">{count}</span> {count === 1 ? one : many}
    </>
  )
}

function NoPlayers({ slug, canManage }: { slug: string; canManage: boolean }) {
  return (
    <Message
      icon="group"
      action={
        canManage ? (
          <Link href={`/g/${slug}/manage/players/new?batch`} className={buttonVariants()}>
            Adicionar jogadores
          </Link>
        ) : undefined
      }
    >
      Ninguém cadastrado ainda.
    </Message>
  )
}

function Message({ icon, action, children }: { icon?: string; action?: ReactNode; children: string }) {
  return (
    <Empty className="bg-transparent">
      <EmptyHeader>
        {icon ? (
          <EmptyMedia variant="icon">
            <Icon path={iconPath(icon)} />
          </EmptyMedia>
        ) : null}
        <EmptyTitle>{children}</EmptyTitle>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Empty role="alert" className="bg-transparent">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon path={iconPath("error")} className="text-error-ink" />
        </EmptyMedia>
        <EmptyTitle>{CONNECTION_ERROR_TEXT}</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry}>Tentar de novo</Button>
      </EmptyContent>
    </Empty>
  )
}

function PlayersLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-input rounded-lg" />
        <Skeleton className="h-10 w-64 rounded-full" />
      </div>
      <div className="flex flex-col rounded-xl bg-surface">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex h-16 items-center gap-3 px-4">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function hasAttributes(player: Player | PlayerWithAttributes): player is PlayerWithAttributes {
  return "skill" in player
}
