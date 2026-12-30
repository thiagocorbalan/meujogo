import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"

type DrawBalanceProps = Omit<React.ComponentProps<"div">, "children"> & {
  averageElo: number
  /** Soma dos gols por partida dos jogadores do time. */
  goalsPerMatch: number
  /** Sem eles, a segunda linha não existe. */
  attributes?: {
    positions: { defense: number; midfield: number; attack: number }
    skill: number
    pace: number
  }
}

const ROUNDING = { maximumFractionDigits: 1 }
const decimal = new Intl.NumberFormat("pt-BR", ROUNDING)
const plural = new Intl.PluralRules("pt-BR", ROUNDING)

/** O resumo de um time sorteado, para comparar com o dos outros. */
function DrawBalance({ averageElo, goalsPerMatch, attributes, className, ...props }: DrawBalanceProps) {
  return (
    <div
      data-slot="draw-balance"
      className={cn("flex flex-col gap-0.5 text-[13px] leading-snug font-medium text-muted-foreground", className)}
      {...props}
    >
      <p>
        <Part>
          ELO médio <Num>{Math.round(averageElo)}</Num>
        </Part>
        {" · "}
        <Part>
          <Num>{decimal.format(goalsPerMatch)}</Num> {counted(goalsPerMatch, "gol", "gols")} por partida
        </Part>
      </p>
      {attributes ? <Attributes {...attributes} /> : null}
    </div>
  )
}

function Attributes({ positions, skill, pace }: NonNullable<DrawBalanceProps["attributes"]>) {
  return (
    <p>
      <Part>
        <Num>{positions.defense}</Num> {counted(positions.defense, "recuado", "recuados")}
      </Part>
      {" · "}
      <Part>
        <Num>{positions.midfield}</Num> meio
      </Part>
      {" · "}
      <Part>
        <Num>{positions.attack}</Num> {counted(positions.attack, "avançado", "avançados")}
      </Part>
      {" · "}
      <Part>
        habilidade <Num>{skill}</Num>
      </Part>
      {" · "}
      <Part>
        velocidade <Num>{pace}</Num>
      </Part>
    </p>
  )
}

function counted(count: number, one: string, many: string): string {
  return plural.select(count) === "one" ? one : many
}

/** Quebra a linha entre as partes, nunca no meio de uma. */
function Part({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>
}

function Num({ children }: { children: React.ReactNode }) {
  return <span className="font-num text-[15px] leading-none font-semibold text-foreground">{children}</span>
}

export { DrawBalance }
export type { DrawBalanceProps }
