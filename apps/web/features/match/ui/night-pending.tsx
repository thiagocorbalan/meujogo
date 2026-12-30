import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { LoadError } from "../../group-shell/load-error"
import type { OpenNight } from "./use-open-match"

/** In the place of what depends on the session, which is not read yet or could not be. */
export function NightPending({ night: { data, error, refetch }, label }: { night: OpenNight; label: string }) {
  if (error || data === null) return <LoadError onRetry={() => void refetch()} />
  return (
    <div role="status" aria-label={label}>
      <Skeleton className="h-56 rounded-xl" />
    </div>
  )
}
