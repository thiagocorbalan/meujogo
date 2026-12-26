import { QueryCache, QueryClient } from "@tanstack/react-query"
import { ApiError, ApiTimeoutError, NetworkError } from "./api-client"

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

function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        const isSessionOver = error instanceof ApiError && error.status === 401
        if (isSessionOver) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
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
