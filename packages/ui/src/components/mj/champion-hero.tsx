import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"
import { iconPath } from "@meujogo/ui/icons"

type ChampionHeroProps = Omit<React.ComponentProps<typeof Hero>, "children" | "action" | "pattern"> & {
  /** Mais de um quando empatam em tudo. */
  champions: readonly (VestFill & { id: string; name: string })[]
  points: number
}

/** O herói de uma sessão encerrada: quem ganhou, com quantos pontos. A coroa é o único ouro dele. */
function ChampionHero({ champions, points, className, ...props }: ChampionHeroProps) {
  return (
    <Hero
      pattern="rhythm"
      className={cn("outline-none focus-visible:ring-3 focus-visible:ring-ring", className)}
      {...props}
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold text-white/90">
        <Icon path={iconPath("champion")} className="size-5 text-gold" />
        {champions.length === 1 ? "Campeão" : "Cocampeões"}
      </p>
      <ul className="flex flex-col gap-3">
        {champions.map(({ id, name, ...vest }) => (
          <li key={id} className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-on-hero-12">
              <Vest {...vest} size="lg" onHero />
            </span>
            <span className="min-w-0 font-display text-2xl leading-tight font-bold wrap-anywhere">{name}</span>
          </li>
        ))}
      </ul>
      <HeroNumber value={points} label={points === 1 ? "ponto" : "pontos"} />
    </Hero>
  )
}

export { ChampionHero }
export type { ChampionHeroProps }
