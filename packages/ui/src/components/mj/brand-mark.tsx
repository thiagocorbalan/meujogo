import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import shield from "@meujogo/brand/logo/meujogo-escudo.svg?url"
import smallShield from "@meujogo/brand/logo/meujogo-escudo-pequeno.svg?url"

/** `primary` é o escudo completo, acima de 48 px de altura; `symbol`, sem o nome, até 48 px. */
const FILES = { primary: shield, symbol: smallShield } as const

type BrandMarkProps = Omit<React.ComponentProps<"span">, "children" | "dangerouslySetInnerHTML"> & {
  variant?: keyof typeof FILES
  /** Nome acessível; vazio torna a marca decorativa. */
  label?: string
  /** O React pré-carrega toda imagem do HTML, até a da tela de não encontrado que o Next embute em cada rota; `low` o impede. */
  fetchPriority?: "auto" | "low"
}

/** O escudo da marca, com as cores dele em qualquer fundo. Altura pela classe. */
function BrandMark({
  variant = "primary",
  label = "Meu Jogo",
  fetchPriority = variant === "symbol" ? "low" : "auto",
  className,
  ...props
}: BrandMarkProps) {
  return (
    <span data-slot="brand-mark" className={cn("inline-block shrink-0 leading-none", className)} {...props}>
      {/* `width` e `height` dão só a proporção, que reserva a largura antes de a imagem chegar. */}
      <img
        src={FILES[variant]}
        fetchPriority={fetchPriority}
        alt={label}
        width={777}
        height={885}
        className="block h-full w-auto max-w-none"
      />
    </span>
  )
}

export { BrandMark }
export type { BrandMarkProps }
