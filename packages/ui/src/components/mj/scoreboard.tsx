import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Vest, vanishesOnHero, type VestFill } from "@meujogo/ui/components/mj/vest"

type ScoreboardTeam = VestFill & {
  name: string
  goals: number
  /** Uma linha por gol: "Guga 2'", "Rafa 5' pen". */
  scorers?: string[]
}

type ScoreboardProps = Omit<React.ComponentProps<"div">, "children"> & {
  home: ScoreboardTeam
  away: ScoreboardTeam
}

type ScoreboardSideProps = { vest: VestFill; name: string; scorers?: string[] }

function ScoreboardSide({ vest, name, scorers }: ScoreboardSideProps) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <span className={cn("mb-2 flex size-[72px] items-center justify-center rounded-full", vanishesOnHero(vest) ? "bg-white" : "bg-on-hero-12")}>
        <Vest {...vest} size="scoreboard" outlined={false} />
      </span>
      <span className="text-sm leading-tight font-semibold text-balance wrap-break-word text-white">{name}</span>
      {scorers?.length ? (
        <span className="mt-1 flex w-full flex-col text-xs leading-tight font-medium wrap-anywhere text-white/75">
          {scorers.map((m, i) => (
            <span key={i}>{m}</span>
          ))}
        </span>
      ) : null}
    </div>
  )
}

/** Placar da partida, para dentro do `ImmersiveBlock`. */
function Scoreboard({ home, away, className, ...props }: ScoreboardProps) {
  const { name: homeName, goals: homeGoals, scorers: homeScorers, ...homeVest } = home
  const { name: awayName, goals: awayGoals, scorers: awayScorers, ...awayVest } = away
  const isWide = homeGoals > 9 || awayGoals > 9
  return (
    <div data-slot="scoreboard" className={cn("grid grid-cols-[1fr_auto_1fr] items-start", className)} {...props}>
      <ScoreboardSide vest={homeVest} name={homeName} scorers={homeScorers} />
      <p
        aria-label={`${homeName} ${homeGoals}, ${awayName} ${awayGoals}`}
        className={cn(
          "px-1 font-num leading-none font-bold tracking-tight whitespace-nowrap text-white",
          isWide ? "pt-4 text-5xl" : "pt-2 text-[64px] max-[379px]:pt-3 max-[379px]:text-[56px]"
        )}
      >
        {homeGoals} × {awayGoals}
      </p>
      <ScoreboardSide vest={awayVest} name={awayName} scorers={awayScorers} />
    </div>
  )
}

export { Scoreboard }
export type { ScoreboardProps, ScoreboardTeam }
