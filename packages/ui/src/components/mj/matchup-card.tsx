import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"

type MatchupTeam = VestFill & { name: string }

type MatchupCardProps = Omit<React.ComponentProps<"div">, "children"> & {
  home: MatchupTeam
  away: MatchupTeam
  /** Por que esses dois jogam, como "Amarelo completou 2 seguidas e sai.". */
  rule?: React.ReactNode
  /** No máximo um `Button`, como "Trocar times". */
  action?: React.ReactNode
}

/** Os dois times de uma partida que ainda vai começar. */
function MatchupCard({ home, away, rule, action, className, ...props }: MatchupCardProps) {
  return (
    <div data-slot="matchup-card" className={cn("flex flex-col items-center gap-3 rounded-xl bg-surface p-4", className)} {...props}>
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Side {...home} />
        <span className="font-num text-3xl leading-none font-semibold text-muted-foreground"> × </span>
        <Side {...away} />
      </div>
      {rule ? <p className="text-center text-sm font-medium wrap-anywhere text-muted-foreground">{rule}</p> : null}
      {action}
    </div>
  )
}

function Side({ name, ...vest }: MatchupTeam) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-2">
      <Vest {...vest} size="scoreboard" />
      <span className="max-w-full text-center text-[15px] leading-tight font-bold wrap-anywhere text-foreground">{name}</span>
    </span>
  )
}

export { MatchupCard }
export type { MatchupCardProps, MatchupTeam }
