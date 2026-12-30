import { Skeleton } from "@meujogo/ui/components/ui/skeleton"

export function SessionLoading() {
  return (
    <div role="status" aria-label="Carregando o jogo" className="flex flex-col gap-6">
      <Skeleton className="h-40 rounded-2xl" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </div>
  )
}
