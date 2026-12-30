import { useState, type RefObject } from "react"
import type { AttendancePlayer, AttendanceStatus, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Input } from "@meujogo/ui/components/ui/input"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName, matchesSearch } from "../players/player-names"
import { PlayersMessage } from "../players/players-message"
import { isGoalkeeper } from "./attendance-choices"
import { sortForList } from "./attendance-order"

type Filter = { value: AttendanceStatus | "all" | "no_answer"; label: string; empty: string }

const FILTERS: readonly Filter[] = [
  { value: "all", label: "Todos", empty: "Ninguém cadastrado ainda." },
  { value: "confirmed", label: "Confirmados", empty: "Ninguém confirmado." },
  { value: "no_answer", label: "Sem resposta", empty: "Ninguém sem resposta." },
  { value: "queued", label: "Na fila", empty: "Ninguém na fila." },
  { value: "injured", label: "Lesionados", empty: "Ninguém lesionado." },
  { value: "declined", label: "Não vão", empty: "Ninguém disse que não vai." },
]

const OUTFIELD = "Linha"

/** How many confirmed players of a section are seen before the rest is asked for. */
const CONFIRMED_SEEN = 4

type AttendanceListProps = {
  players: readonly AttendancePlayer[]
  session: Session
  /** Who runs the game finds a player by name, and sees all of them to mark. */
  isOperator: boolean
  /** Missing for a player that cannot be marked. */
  onOpen: (player: AttendancePlayer) => (() => void) | undefined
  listRef: RefObject<HTMLElement | null>
}

export function AttendanceList({ players, session, isOperator, onOpen, listRef }: AttendanceListProps) {
  const [filter, setFilter] = useState(FILTERS[0])
  const [search, setSearch] = useState("")
  const [isExpanded, setIsExpanded] = useState(false)
  const matching = players.filter((player) => isIn(filter, player))
  const found = sortForList(matching.filter((player) => matchesSearch(player, search)))
  const sections = [
    { title: "Goleiros", players: found.filter((player) => isGoalkeeper(player, session)) },
    { title: OUTFIELD, players: found.filter((player) => !isGoalkeeper(player, session)) },
  ].filter((section) => section.players.length > 0)
  const isShort = !isOperator && !isExpanded && filter.value === "all"

  function expand() {
    setIsExpanded(true)
    // The row that was tapped is gone.
    listRef.current?.focus({ preventScroll: true })
  }

  if (players.length === 0) return <PlayersMessage icon="group">{FILTERS[0].empty}</PlayersMessage>
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {isOperator ? (
          <Input
            type="search"
            icon={iconPath("search")}
            aria-label="Buscar jogador"
            placeholder="Buscar jogador"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="bg-surface"
          />
        ) : null}
        <FilterPills
          label="Filtrar presença"
          options={FILTERS.map((option) => ({
            value: option.value,
            label: option.label,
            count: players.filter((player) => isIn(option, player)).length,
          }))}
          value={filter.value}
          onChange={(value) => setFilter(FILTERS.find((option) => option.value === value) ?? FILTERS[0])}
        />
      </div>
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label="Lista de presença"
        className="flex flex-col gap-6 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {sections.map((section) => (
          <PlayersSection key={section.title} {...section} onOpen={onOpen} onExpand={isShort ? expand : undefined} />
        ))}
        {sections.length === 0 ? (
          <PlayersMessage>{matching.length === 0 ? filter.empty : "Ninguém com esse nome."}</PlayersMessage>
        ) : null}
      </section>
    </div>
  )
}

type PlayersSectionProps = Pick<AttendanceListProps, "players" | "onOpen"> & {
  title: string
  /** With it, only the first confirmed players are shown. */
  onExpand?: () => void
}

function PlayersSection({ title, players, onOpen, onExpand }: PlayersSectionProps) {
  const others = players.filter(({ status, isMe }) => status === "confirmed" && !isMe)
  // Asking for a single one would take as much room as showing it.
  const isLong = others.length > CONFIRMED_SEEN + 1
  const hidden = onExpand && isLong ? others.slice(CONFIRMED_SEEN) : []
  const firstHidden = hidden[0]?.id

  return (
    <ListGroup title={title}>
      {players.map((player) =>
        player.id === firstHidden ? (
          <ListRow
            key="more"
            title={`Ver mais ${String(hidden.length)} confirmados`}
            end={<Icon path={iconPath("expand")} className="size-5 text-ink" />}
            onClick={onExpand}
          />
        ) : hidden.includes(player) ? null : (
          <PlayerRow
            key={player.id}
            player={player}
            isGoalkeeperInField={title === OUTFIELD && player.position === "goalkeeper"}
            onOpen={onOpen(player)}
          />
        )
      )}
    </ListGroup>
  )
}

type PlayerRowProps = {
  player: AttendancePlayer
  isGoalkeeperInField: boolean
  onOpen?: () => void
}

function PlayerRow({ player, isGoalkeeperInField, onOpen }: PlayerRowProps) {
  return (
    <ListRow
      height="tall"
      self={player.isMe}
      start={<PlayerAvatar initials={initialsOf(displayName(player))} photo={player.avatarUrl ?? undefined} />}
      title={displayName(player)}
      meta={
        <>
          {player.isMe ? "Você · " : null}
          {player.type === "guest" ? "Convidado · " : null}
          {isGoalkeeperInField ? "Goleiro · " : null}
          ELO <span className="font-num font-semibold">{player.elo}</span>
        </>
      }
      end={<AttendanceChip player={player} />}
      onClick={onOpen}
    />
  )
}

function AttendanceChip({ player: { status, queuePosition } }: { player: AttendancePlayer }) {
  switch (status) {
    case "confirmed":
      return <StatusChip dot="confirmed">Confirmado</StatusChip>
    case "declined":
      return <StatusChip dot="absent">Não vai</StatusChip>
    case "injured":
      return <StatusChip icon={iconPath("injured")}>Lesionado</StatusChip>
    case "queued":
      return <StatusChip icon={iconPath("queue")}>{queuePosition === null ? "Na fila" : `${String(queuePosition)}º na fila`}</StatusChip>
    case null:
      return <StatusChip icon={iconPath("no-answer")}>Sem resposta</StatusChip>
  }
}

function isIn({ value }: Filter, { status }: AttendancePlayer): boolean {
  return value === "all" || value === (status ?? "no_answer")
}
