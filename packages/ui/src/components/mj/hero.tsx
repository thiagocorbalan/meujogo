import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { BrandPattern, type PatternName } from "@meujogo/ui/components/mj/brand-pattern"

type HeroProps = React.ComponentProps<"section"> & {
  /** Impulso no placar, no próximo jogo e na presença; ritmo na tabela da sessão. */
  pattern?: PatternName | null
  /** A única ação do herói: um `HeroAction` (ou o par `HeroAction` + `HeroAction variant="outline"`). */
  action?: React.ReactNode
}

/** O bloco roxo da tela, um por tela, com o número-chave. */
function Hero({ pattern = "impulse", action, className, children, ...props }: HeroProps) {
  return (
    <section
      data-slot="hero"
      className={cn("relative overflow-hidden rounded-2xl bg-hero p-5 text-white", className)}
      {...props}
    >
      {pattern ? <BrandPattern pattern={pattern} /> : null}
      <div className="relative flex flex-col gap-4">
        {children}
        {action ? <div className="flex items-center gap-2">{action}</div> : null}
      </div>
    </section>
  )
}

type HeroNumberProps = React.ComponentProps<"div"> & {
  value: React.ReactNode
  label?: React.ReactNode
}

/** O número-chave: Rajdhani 48 com o rótulo na linha de base. */
function HeroNumber({ value, label, className, ...props }: HeroNumberProps) {
  return (
    <div className={cn("flex items-baseline gap-2", className)} {...props}>
      <span className="font-num text-5xl leading-none font-bold">{value}</span>
      {label ? <span className="text-sm font-medium text-white/90">{label}</span> : null}
    </div>
  )
}

const ACTION_VARIANTS = {
  filled: "h-button flex-1 rounded-full bg-white px-6 text-base font-bold text-purple hover:brightness-95",
  outline:
    "h-button rounded-full border-[1.5px] border-white/60 px-6 text-[15px] font-semibold text-white hover:bg-white/10",
  text: "min-h-11 rounded-sm text-sm font-semibold text-white underline-offset-4 hover:underline",
} as const

type HeroActionProps = React.ComponentProps<"button"> & {
  /** `outline` no par de resposta ("Vou jogar" / "Não vou") e no "Mudar"; `text` para o que vem depois da resposta. */
  variant?: keyof typeof ACTION_VARIANTS
}

function HeroAction({ variant = "filled", className, type = "button", ...props }: HeroActionProps) {
  return (
    <button
      type={type}
      data-slot="hero-action"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-body outline-none transition-[background-color,transform] duration-150 focus-visible:ring-3 focus-visible:ring-ring active:not-aria-disabled:translate-y-px disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60 [&_svg]:size-5",
        ACTION_VARIANTS[variant],
        className
      )}
      {...props}
    />
  )
}

/** Pílula de informação dentro do herói (branco 12%). */
function HeroPill({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full bg-on-hero-12 px-3 py-1 text-[13px] font-medium text-white", className)}
      {...props}
    />
  )
}

export { Hero, HeroNumber, HeroAction, HeroPill }
export type { HeroProps, HeroNumberProps, HeroActionProps }
