import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { useImageSource, type ImageSource } from "@meujogo/ui/hooks/use-image-source"
import { initialsOf } from "@meujogo/ui/lib/initials"

const SIZES = {
  // Só no topo do app, que tem altura fixa.
  24: "size-[24px] rounded-md text-[10px]",
  40: "size-10 rounded-lg text-sm",
  56: "size-14 rounded-xl text-lg",
  80: "size-20 rounded-xl text-2xl",
} as const

type GroupCrestProps = {
  name: string
  /** Endereço do emblema ou o arquivo escolhido e ainda não enviado. */
  emblem?: ImageSource | null
  /** Cor do grupo; sem ela, o roxo do app. */
  color?: string | null
  /** A cor das iniciais que mais contrasta com `color`. */
  initialsColor?: string
  size?: keyof typeof SIZES
  className?: string
}

/** O escudo do grupo: o emblema ou, sem ele, as iniciais sobre a cor. É decorativo, porque o nome está ao lado. */
function GroupCrest({ name, emblem, color, initialsColor, size = 40, className }: GroupCrestProps) {
  const [opened, setOpened] = React.useState<ImageSource | null>(null)
  const isOpened = Boolean(emblem) && opened === emblem

  return (
    <span
      aria-hidden="true"
      data-slot="group-crest"
      // Sob o emblema, a cor apareceria na transparência e na borda dos cantos.
      style={color && !isOpened ? { backgroundColor: color, color: initialsColor } : undefined}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden font-display leading-none font-semibold text-white",
        isOpened ? "bg-white" : "bg-purple",
        SIZES[size],
        className
      )}
    >
      {isOpened ? null : initialsOf(name) || <Icon path={iconPath("group")} className="size-3/5" />}
      {emblem ? (
        <Emblem source={emblem} isOpened={isOpened} onOpen={() => setOpened(emblem)} onFail={() => setOpened(null)} />
      ) : null}
    </span>
  )
}

type EmblemProps = { source: ImageSource; isOpened: boolean; onOpen: () => void; onFail: () => void }

function Emblem({ source, isOpened, onOpen, onFail }: EmblemProps) {
  const show = useImageSource(source)
  return (
    <img
      ref={show}
      alt=""
      onLoad={onOpen}
      onError={onFail}
      className={cn("absolute inset-0 size-full object-cover", isOpened ? null : "invisible")}
    />
  )
}

export { GroupCrest }
export type { GroupCrestProps }
