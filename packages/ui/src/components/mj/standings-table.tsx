import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@meujogo/ui/components/ui/table"
import { iconPath } from "@meujogo/ui/icons"

type StandingsTeam = VestFill & {
  id: string
  name: string
  /** Times empatados repetem a posição. */
  position: number
  /** Leva a coroa. Cocampeões são mais de um. */
  leader: boolean
  points: number
  played: number
  wins: number
  draws: number
  losses: number
  goalDifference: number
}

type StandingsTableProps = {
  /** Já na ordem da classificação. */
  teams: readonly StandingsTeam[]
  /** Nome acessível da tabela. */
  label: string
}

const COLUMNS = [
  { key: "points", short: "P", name: "Pontos" },
  { key: "played", short: "J", name: "Jogos" },
  { key: "wins", short: "V", name: "Vitórias" },
  { key: "draws", short: "E", name: "Empates" },
  { key: "losses", short: "D", name: "Derrotas" },
  { key: "goalDifference", short: "SG", name: "Saldo de gols" },
] as const

/** Classificação dos times na noite, com a regra do desempate embaixo. */
function StandingsTable({ teams, label }: StandingsTableProps) {
  return (
    <div data-slot="standings-table" className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-xl bg-surface">
        <Table aria-label={label}>
          <TableHeader>
            <TableRow>
              <TableHead className="pr-1 pl-4">
                <Short text="#" name="Posição" />
              </TableHead>
              <TableHead className="px-1">Time</TableHead>
              {COLUMNS.map(({ key, short, name }) => (
                <TableHead key={key} className="px-1 text-right last:pr-4 sm:px-1.5">
                  <Short text={short} name={name} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {teams.map((team) => (
              <TeamRow key={team.id} {...team} />
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="px-1 text-[13px] leading-tight font-medium text-muted-foreground">
        Desempate: pontos › saldo › gols pró › confronto direto
      </p>
    </div>
  )
}

function TeamRow({ name, position, leader, color, hex, ...numbers }: StandingsTeam) {
  const vest = { color, hex } as VestFill
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className="pr-1 pl-4">
        <span className="flex items-center gap-1">
          <span className={cn("font-num text-base font-semibold", leader ? "font-bold text-foreground" : "text-muted-foreground")}>
            {position}
          </span>
          {leader ? <Icon path={iconPath("champion")} title="1º lugar" className="size-4 text-gold" /> : null}
        </span>
      </TableCell>
      <TableCell className="px-1 whitespace-normal">
        <span className="flex items-center gap-2 text-sm leading-tight font-semibold text-foreground">
          <Vest {...vest} />
          <span className="min-w-0 wrap-break-word">{name}</span>
        </span>
      </TableCell>
      {COLUMNS.map(({ key }) => (
        <TableCell
          key={key}
          className={cn(
            "px-1 text-right font-num text-base font-semibold last:pr-4 sm:px-1.5",
            key === "points" || key === "goalDifference" ? "text-foreground" : "text-fg-2",
            key === "points" && "font-bold"
          )}
        >
          {key === "goalDifference" ? signed(numbers[key]) : numbers[key]}
        </TableCell>
      ))}
    </TableRow>
  )
}

function Short({ text, name }: { text: string; name: string }) {
  return (
    <>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{name}</span>
    </>
  )
}

function signed(difference: number): string {
  if (difference === 0) return "0"
  return difference > 0 ? `+${difference}` : `−${-difference}`
}

export { StandingsTable }
export type { StandingsTableProps, StandingsTeam }
