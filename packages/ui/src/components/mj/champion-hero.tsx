import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { HeroNumber } from "@meujogo/ui/components/mj/hero"
import { Vest, vanishesOnHero, type VestFill } from "@meujogo/ui/components/mj/vest"
import { iconPath } from "@meujogo/ui/icons"

type ChampionHeroProps = Omit<React.ComponentProps<"section">, "children"> & {
  /** Mais de um quando empatam em tudo. */
  champions: readonly (VestFill & { id: string; name: string })[]
  points: number
}

/** Quem ganhou a sessão e com quantos pontos, para dentro do `ImmersiveBlock`. Os pontos são ouro só com um campeão. */
function ChampionHero({ champions, points, className, ...props }: ChampionHeroProps) {
  const isAlone = champions.length === 1
  return (
    <section
      data-slot="champion-hero"
      className={cn(
        "flex flex-col items-center gap-4 rounded-2xl py-3 text-center text-white outline-none focus-visible:ring-3 focus-visible:ring-ring",
        className
      )}
      {...props}
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold text-white/90">
        <Icon path={iconPath("champion")} className="size-5 text-gold" />
        {isAlone ? "Campeão" : "Cocampeões"}
      </p>
      <ul className="flex w-full flex-wrap justify-center gap-x-6 gap-y-4">
        {champions.map(({ id, name, ...vest }) => (
          <li key={id} className={cn("flex min-w-0 flex-col items-center gap-2", isAlone ? "max-w-full" : "max-w-[136px]")}>
            <span
              className={cn(
                "flex size-[72px] items-center justify-center rounded-full",
                vanishesOnHero(vest) ? "bg-white" : "bg-on-hero-12"
              )}
            >
              <Vest {...vest} size="scoreboard" outlined={false} />
            </span>
            <span
              className={cn("max-w-full font-display leading-tight font-semibold wrap-anywhere", isAlone ? "text-2xl" : "text-base")}
            >
              {name}
            </span>
          </li>
        ))}
      </ul>
      <HeroNumber
        value={<span className={cn(isAlone && "text-gold")}>{points}</span>}
        label={points === 1 ? "ponto" : "pontos"}
      />
    </section>
  )
}

export { ChampionHero }
export type { ChampionHeroProps }
