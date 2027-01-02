import * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { useImageSource, type ImageSource } from "@meujogo/ui/hooks/use-image-source"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"

type PhotoFrameProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** O endereço da foto salva ou um arquivo ainda não enviado. */
  source: ImageSource | null
  alt: string
  /** `contain` mostra a foto inteira; `cover` preenche a moldura. */
  fit?: "contain" | "cover"
  /** No lugar da moldura sem foto, ou com uma que não abre. */
  fallback?: React.ReactNode
}

/** Uma foto em 4:3, que já ocupa o lugar dela enquanto carrega. */
function PhotoFrame({ source, alt, fit = "contain", fallback = null, className, ...props }: PhotoFrameProps) {
  const [broken, setBroken] = React.useState<ImageSource | null>(null)

  if (source === null || source === broken) return fallback
  return (
    <div data-slot="photo-frame" className={cn("aspect-4/3 w-full overflow-hidden rounded-xl bg-tint-6", className)} {...props}>
      <Photo source={source} alt={alt} fit={fit} onError={() => setBroken(source)} />
    </div>
  )
}

function Photo({ source, alt, fit, onError }: { source: ImageSource; alt: string; fit: "contain" | "cover"; onError: () => void }) {
  const show = useImageSource(source)
  return (
    <img
      ref={show}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={onError}
      className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")}
    />
  )
}

/** Onde a foto vai ficar. */
function EmptyPhotoFrame({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="photo-frame-empty"
      className={cn("flex aspect-4/3 w-full items-center justify-center rounded-xl bg-tint-6 text-muted-foreground", className)}
      {...props}
    >
      <Icon path={iconPath("photo")} className="size-10" />
    </div>
  )
}

export { PhotoFrame, EmptyPhotoFrame }
export type { PhotoFrameProps }
