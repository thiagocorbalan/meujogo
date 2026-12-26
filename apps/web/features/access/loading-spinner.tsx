import { Spinner } from "@meujogo/ui/components/ui/spinner"

export function LoadingSpinner({ className }: { className?: string }) {
  // `Icon` hides itself from assistive technology unless told otherwise.
  return <Spinner aria-hidden={false} aria-label="Carregando" className={className} />
}
