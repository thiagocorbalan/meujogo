import { QueryClient } from "@tanstack/react-query"

let browserQueryClient: QueryClient | undefined

/** A shared client on the server would leak one person's data into another's request. */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") return new QueryClient()
  browserQueryClient ??= new QueryClient()
  return browserQueryClient
}
