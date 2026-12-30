import type { QueryClient } from "@tanstack/react-query"
import { isSessionOver } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { AccountChangedError, accessQuery, confirmAccount, isStillSignedIn } from "../access/access-query"
import { sessionQuery } from "../sessions/session-queries"
import type { LivePlace } from "./live-query-keys"
import type { ReopenAnswer } from "./session-stream"

/**
 * An `EventSource` does not tell why it was refused, so this asks the API the way the screens do, and what they
 * already show for a lost access comes from the same answers. Rejects when the API does not tell.
 */
export async function confirmLiveAccess(client: QueryClient, { slug, sessionId }: LivePlace): Promise<ReopenAnswer> {
  const access = client.getQueryData(accessQuery.queryKey)
  if (access?.status !== "signed_in") return "denied"
  const { email } = access.account
  try {
    await confirmAccount(client, email)
    // Reading would put the session back in the cache that a sign-out emptied.
    if (!isStillSignedIn(client, email)) return "denied"
    const session = await client.fetchQuery({ ...sessionQuery(slug, sessionId), staleTime: 0 })
    return session === null ? "denied" : "allowed"
  } catch (error) {
    if (error instanceof AccountChangedError) return "denied"
    if (!isSessionOver(error)) throw error
    void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    return "denied"
  }
}
