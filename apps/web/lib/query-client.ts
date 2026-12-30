import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query"
import { AccountChangedError, MAYBE_SAVED } from "./account-errors"
import { warnAccountChanged, warnMaybeSaved } from "./account-notice"
import { ApiError, ApiTimeoutError, isSessionOver, NetworkError } from "./api-client"

export const ACCESS_QUERY_KEY = ["access"]

/** For every query that reads the API. */
export const apiQueryDefaults = {
  // Otherwise a query without a connection waits, paused, instead of failing.
  networkMode: "always",
  staleTime: 60_000,
  retry: (failures: number, error: Error) => failures < 1 && isTemporary(error),
} as const

let browserQueryClient: QueryClient | undefined

/** A shared client on the server would leak one person's data into another's request. */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") return createQueryClient()
  browserQueryClient ??= createQueryClient()
  return browserQueryClient
}

export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (isSessionOver(error)) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      },
    }),
    mutationCache: new MutationCache({
      // Here, because the screen that asked is taken away with its account before it could tell.
      onError: (error) => {
        if (!(error instanceof AccountChangedError) || error.unsaved === null) return
        if (error.unsaved === MAYBE_SAVED) warnMaybeSaved()
        else warnAccountChanged(error.unsaved)
      },
    }),
  })
  return queryClient
}

/** A timeout is left out because the person already waited for the whole limit. */
function isTemporary(error: Error): boolean {
  if (error instanceof ApiTimeoutError) return false
  return error instanceof NetworkError || (error instanceof ApiError && error.status >= 500)
}
