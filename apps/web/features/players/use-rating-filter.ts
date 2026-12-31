import { useSearchParams } from "next/navigation"
import { sessionSchema, type PlayerWithAttributes } from "@meujogo/shared"
import type { FilterOption } from "@meujogo/ui/components/mj/filter-pills"
import { useQuery } from "@tanstack/react-query"
import { unratedPlayersQuery } from "../sessions/closing-queries"

export type RatingFilter = "all" | "unrated" | "last-session"

type RatingFilterOptions = {
  slug: string
  players: readonly PlayerWithAttributes[]
  canRead: boolean
}

/** The filter of the address. The one of the last session is only there for an address with a session that can be read. */
export function useRatingFilter({ slug, players, canRead }: RatingFilterOptions) {
  const params = useSearchParams()
  const asked = params.get("filter")
  const sessionId = sessionIdOf(params.get("session"))
  const { data, isPending } = useQuery({
    ...unratedPlayersQuery(slug, sessionId ?? ""),
    enabled: sessionId !== null && canRead,
  })

  const unrated = players.filter(isUnrated)
  const playedIds = data && new Set(data.players.map(({ id }) => id))
  const lastSession = playedIds && unrated.filter(({ id }) => playedIds.has(id))
  const options: FilterOption<RatingFilter>[] = [
    { value: "all", label: "Todos" },
    { value: "unrated", label: "Sem avaliação", count: unrated.length },
  ]
  if (lastSession) options.push({ value: "last-session", label: "Jogaram na última sessão", count: lastSession.length })
  const filter = options.find(({ value }) => value === asked)?.value ?? "all"

  return {
    filter,
    options,
    filtered: { all: players, unrated, "last-session": lastSession ?? [] }[filter],
    unratedCount: unrated.length,
    /** Whether it is not known yet who the filter of the address shows. */
    isLoading: asked === "last-session" && sessionId !== null && isPending,
    choose: writeFilter,
  }
}

export function isUnrated({ attributesRatedAt }: PlayerWithAttributes): boolean {
  return attributesRatedAt === null
}

/** The address can be written by anybody, and the id goes into the one of the API. */
function sessionIdOf(asked: string | null): string | null {
  return sessionSchema.shape.id.safeParse(asked).data ?? null
}

/** In the address, so that a link opens the list already filtered. */
function writeFilter(filter: RatingFilter): void {
  const params = new URLSearchParams(window.location.search)
  params.set("filter", filter)
  window.history.replaceState(null, "", `?${params.toString()}`)
}
