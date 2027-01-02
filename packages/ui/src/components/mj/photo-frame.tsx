import * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { useImageSource, type ImageSource } from "@meujogo/ui/hooks/use-image-source"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"

type Retry = { isRetrying: boolean; retry: () => void }

type PhotoFrameProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** The address of a saved photo, or a file that was not sent yet. */
  source: ImageSource | null
  alt: string
  /** `contain` shows the whole photo; `cover` fills the frame. */
  fit?: "contain" | "cover"
  /** In the place of the frame without a photo, or with one that does not open. */
  fallback?: React.ReactNode
  /** In the place of `fallback` for a photo that exists and does not open. */
  unopened?: (retry: Retry) => React.ReactNode
  /** When the address was last read. A new read tries again a photo that did not open. */
  readAt?: number
  /** Right before a photo that had not opened takes the place of what was there. */
  onReopen?: () => void
}

type Failure = { source: ImageSource; readAt: number | undefined; isRetrying: boolean }

/** A photo in 4:3, which already takes its place while it loads. */
function PhotoFrame({ source, alt, fit = "contain", fallback = null, unopened, readAt, onReopen, className, ...props }: PhotoFrameProps) {
  const [lastFailure, setLastFailure] = React.useState<Failure | null>(null)
  const failure = lastFailure?.source === source ? lastFailure : null
  const hasFailed = failure !== null

  if (failure && !failure.isRetrying && failure.readAt !== readAt) setLastFailure({ ...failure, readAt, isRetrying: true })

  const retry = React.useCallback(() => setLastFailure((current) => current && { ...current, isRetrying: true }), [])
  React.useEffect(() => {
    if (!hasFailed) return
    window.addEventListener("online", retry)
    return () => window.removeEventListener("online", retry)
  }, [hasFailed, retry])

  if (source === null) return fallback
  function reveal() {
    if (!hasFailed) return
    onReopen?.()
    setLastFailure(null)
  }
  return (
    <>
      {failure ? (unopened?.({ isRetrying: failure.isRetrying, retry }) ?? fallback) : null}
      {failure && !failure.isRetrying ? null : (
        <div
          key="photo"
          data-slot="photo-frame"
          // What is there stays until the photo opens, so that a new try that fails changes nothing on the screen.
          hidden={hasFailed}
          className={cn("aspect-4/3 w-full overflow-hidden rounded-xl bg-tint-6", className)}
          {...props}
        >
          <Photo
            source={source}
            alt={alt}
            fit={fit}
            // A lazy image that is hidden never loads.
            loading={hasFailed ? "eager" : "lazy"}
            onLoad={reveal}
            onError={() => setLastFailure({ source, readAt, isRetrying: false })}
          />
        </div>
      )}
    </>
  )
}

type PhotoProps = Pick<React.ComponentProps<"img">, "alt" | "loading" | "onLoad" | "onError"> & {
  source: ImageSource
  fit: "contain" | "cover"
}

function Photo({ source, fit, ...props }: PhotoProps) {
  const show = useImageSource(source)
  return (
    <img
      {...props}
      ref={show}
      referrerPolicy="no-referrer"
      decoding="async"
      className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")}
    />
  )
}

/** Where the photo is going to be. */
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

/** For who can change the photo, and so has to know that there is one. */
function UnopenedPhoto({ isRetrying, retry }: Retry) {
  return (
    <div data-slot="photo-unopened" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface p-4">
      <p className="flex min-w-0 items-center gap-3 text-sm font-semibold text-foreground">
        <Icon path={iconPath("photo")} className="size-5 text-muted-foreground" />
        A foto não abriu.
      </p>
      <Button
        variant="secondary"
        size="sm"
        disabled={isRetrying}
        focusableWhenDisabled
        aria-busy={isRetrying || undefined}
        onClick={retry}
      >
        Tentar de novo
      </Button>
    </div>
  )
}

export { PhotoFrame, EmptyPhotoFrame, UnopenedPhoto }
export type { PhotoFrameProps }
