import { Spinner } from "@meujogo/ui/components/ui/spinner"

export function LoadingSpinner({ className }: { className?: string }) {
  // `Icon` hides itself from assistive technology unless told otherwise.
  return <Spinner aria-hidden={false} aria-label="Carregando" className={className} />
}

/** In place of a whole screen. */
export function LoadingScreen() {
  return (
    <main className="flex min-h-svh items-center justify-center">
      <LoadingSpinner className="size-8 text-ink" />
    </main>
  )
}
