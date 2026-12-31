import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"

/**
 * Faixa do modo de teste, presa no topo da janela. Fica acima do véu das folhas e dos diálogos, para
 * ninguém confundir com uma partida de verdade.
 */
function SimulationBanner({ className, ...props }: Omit<React.ComponentProps<"p">, "children">) {
  return (
    <p
      role="note"
      data-slot="simulation-banner"
      className={cn(
        "sticky top-0 z-60 flex min-h-8 shrink-0 items-center justify-center gap-1.5 border-b border-line bg-tint-10 px-4 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1 text-center font-body text-[13px] leading-tight font-semibold text-ink",
        className
      )}
      {...props}
    >
      <Icon path={iconPath("info")} className="size-4" />
      <span>SIMULAÇÃO · nada é gravado</span>
    </p>
  )
}

export { SimulationBanner }
