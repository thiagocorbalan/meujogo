import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import shield80 from "@meujogo/brand/logo/meujogo-escudo-80.webp?url"
import shield160 from "@meujogo/brand/logo/meujogo-escudo-160.webp?url"
import shield240 from "@meujogo/brand/logo/meujogo-escudo-240.webp?url"
import shield320 from "@meujogo/brand/logo/meujogo-escudo-320.webp?url"
import shield480 from "@meujogo/brand/logo/meujogo-escudo-480.webp?url"

/** `primary` até 160 px de altura, `symbol` até 80 px. */
const FILES = {
  primary: { src: shield160, srcSet: `${shield160} 1x, ${shield320} 2x, ${shield480} 3x` },
  symbol: {
    src: shield80,
    srcSet: `${shield80} 1x, ${shield160} 2x, ${shield240} 3x`,
    // O React pré-carrega toda imagem do HTML, até a da tela de não encontrado que o Next embute em cada rota; `low` o impede.
    fetchPriority: "low",
  },
} as const

type BrandMarkProps = Omit<React.ComponentProps<"span">, "children" | "dangerouslySetInnerHTML"> & {
  variant?: keyof typeof FILES
  /** Nome acessível; vazio torna a marca decorativa. */
  label?: string
}

/** O escudo da marca, com as cores dele em qualquer fundo. Altura pela classe. */
function BrandMark({ variant = "primary", label = "Meu Jogo", className, ...props }: BrandMarkProps) {
  return (
    <span data-slot="brand-mark" className={cn("inline-block shrink-0 leading-none", className)} {...props}>
      {/* `width` e `height` dão só a proporção, que reserva a largura antes de a imagem chegar. */}
      <img {...FILES[variant]} alt={label} width={812} height={922} className="block h-full w-auto max-w-none" />
    </span>
  )
}

export { BrandMark }
export type { BrandMarkProps }
