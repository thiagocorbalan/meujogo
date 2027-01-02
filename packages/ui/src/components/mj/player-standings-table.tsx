import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { ShortLabel } from "@meujogo/ui/components/mj/short-label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@meujogo/ui/components/ui/table"
import { iconPath } from "@meujogo/ui/icons"

const CROWN_TITLES = { champion: "Campeão da temporada", leader: "1º lugar" } as const

type PlayerStanding = {
  id: string
  name: string
  initials: string
  photo?: string
  /** Quem empata em tudo repete a posição. */
  position: number
  points: number
  played: number
  wins: number
  draws: number
  losses: number
  /** De 0 a 1. */
  pointsRate: number
  goals: number
  /** A coroa: de quem foi campeão, ou de quem está em 1º. Pode ser de mais de um, ou de ninguém. */
  crown?: keyof typeof CROWN_TITLES
  /** A linha de quem lê. */
  self?: boolean
}

type PlayerStandingsTableProps = {
  /** Já na ordem da classificação. */
  players: readonly PlayerStanding[]
  /** Nome acessível da tabela. */
  label: string
}

const COLUMNS = [
  { key: "points", short: "P", name: "Pontos" },
  { key: "played", short: "J", name: "Jogos" },
  { key: "pointsRate", short: "%", name: "Aproveitamento" },
  { key: "goals", short: "G", name: "Gols" },
] as const

/** Classificação dos jogadores por pontos, com vitórias, empates e derrotas embaixo do nome. */
function PlayerStandingsTable({ players, label }: PlayerStandingsTableProps) {
  return (
    <div data-slot="player-standings-table" className="overflow-hidden rounded-xl bg-surface">
      <Table aria-label={label}>
        <TableHeader>
          <TableRow>
            <TableHead className="pr-1 pl-4">
              <ShortLabel text="#" name="Posição" />
            </TableHead>
            <TableHead className="px-1">Jogador</TableHead>
            {COLUMNS.map(({ key, short, name }) => (
              <TableHead key={key} className="px-1 text-right last:pr-4 sm:px-2">
                <ShortLabel text={short} name={name} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {players.map((player) => (
            <PlayerStandingRow key={player.id} {...player} />
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function PlayerStandingRow({ name, initials, photo, position, crown, self, ...numbers }: PlayerStanding) {
  return (
    <TableRow self={self} className="not-data-self:hover:bg-transparent">
      <TableCell className="pr-1 pl-4">
        <span className="flex items-center gap-1">
          <span className={cn("font-num text-base font-semibold", crown ? "font-bold text-foreground" : "text-muted-foreground")}>
            {position}
          </span>
          {crown ? <Icon path={iconPath("champion")} title={CROWN_TITLES[crown]} className="size-4 text-gold" /> : null}
        </span>
      </TableCell>
      <TableCell className="w-full px-1 whitespace-normal">
        <span className="flex items-center gap-2">
          <PlayerAvatar initials={initials} photo={photo} size={32} />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm leading-tight font-semibold wrap-anywhere text-foreground">
              {name}
              {self ? <span className="font-medium text-muted-foreground"> (você)</span> : null}
            </span>
            <Record {...numbers} />
          </span>
        </span>
      </TableCell>
      {COLUMNS.map(({ key }) => (
        <TableCell
          key={key}
          className={cn(
            "px-1 text-right font-num text-base font-semibold last:pr-4 sm:px-2",
            key === "points" ? "font-bold text-foreground" : "text-fg-2"
          )}
        >
          {key === "pointsRate" ? `${String(Math.round(numbers.pointsRate * 100))}%` : numbers[key]}
        </TableCell>
      ))}
    </TableRow>
  )
}

function Record({ wins, draws, losses }: Pick<PlayerStanding, "wins" | "draws" | "losses">) {
  const spoken = [
    counted(wins, "vitória", "vitórias"),
    counted(draws, "empate", "empates"),
    counted(losses, "derrota", "derrotas"),
  ].join(", ")
  return (
    <span className="font-num text-[13px] leading-tight font-semibold text-muted-foreground">
      <span aria-hidden="true">
        {wins}V {draws}E {losses}D
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  )
}

function counted(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`
}

export { PlayerStandingsTable }
export type { PlayerStandingsTableProps, PlayerStanding }
