import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { LiveDot } from "@meujogo/ui/components/mj/live-badge"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"

type MatchRowTeam = VestFill & { name: string }

type MatchRowProps = {
  /** A ordem na sessão. */
  number: number
  /** Sem ela, os times ainda estão a definir. */
  match?: {
    home: MatchRowTeam
    away: MatchRowTeam
    homeGoals: number
    awayGoals: number
    /** Em andamento: a linha em roxo 6% e o ponto vermelho no placar. */
    live?: boolean
    /** Como "Empate · Amarelo ficou". */
    note?: string
  }
}

/** Uma partida da sessão, para dentro do `ListGroup`. */
function MatchRow({ number, match }: MatchRowProps) {
  return (
    <li data-slot="match-row" className={cn("group/row pl-4", match?.live && "bg-tint-6")}>
      <div className="flex flex-col justify-center border-b border-line py-2 pr-4 group-last/row:border-b-0 min-h-row">
        <div className="flex items-center gap-2">
          <span className={cn("w-5 shrink-0 font-num text-base font-semibold", match?.live ? "text-ink" : "text-muted-foreground")}>
            {number}
          </span>
          {match ? <Matchup {...match} /> : <Undefined />}
        </div>
        {match?.note ? <p className="ml-7 text-[13px] leading-tight font-medium text-muted-foreground">{match.note}</p> : null}
      </div>
    </li>
  )
}

function Matchup({ home, away, homeGoals, awayGoals, live }: NonNullable<MatchRowProps["match"]>) {
  const { name: homeName, ...homeVest } = home
  const { name: awayName, ...awayVest } = away
  return (
    <>
      <TeamName className="flex-1">
        <Vest {...homeVest} />
        <span className="min-w-0 wrap-break-word">{homeName}</span>
      </TeamName>
      <span
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-num text-lg leading-none font-semibold text-foreground",
          live ? "bg-tint-10" : "bg-surface-2"
        )}
      >
        {homeGoals} × {awayGoals}
        {live ? <LiveDot /> : null}
      </span>
      <TeamName className="flex-1 justify-end text-right">
        <span className="min-w-0 wrap-break-word">{awayName}</span>
        <Vest {...awayVest} />
      </TeamName>
    </>
  )
}

function TeamName({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("flex min-w-0 items-center gap-2 text-sm leading-tight font-semibold text-foreground", className)}
      {...props}
    />
  )
}

function Undefined() {
  return (
    <span className="flex flex-1 items-center justify-between text-[15px] font-medium text-muted-foreground">
      <span>A definir</span>
      <span aria-hidden="true">—</span>
      <span aria-hidden="true">A definir</span>
    </span>
  )
}

export { MatchRow }
export type { MatchRowProps, MatchRowTeam }
