import type { QueryClient } from "@tanstack/react-query"
import { isSessionOver } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { AccountChangedError, accessQuery, confirmAccount, isStillSignedIn } from "../access/access-query"
import { sessionQuery } from "../sessions/session-queries"
import type { LivePlace } from "./live-query-keys"

export type AccessAnswer = "allowed" | "denied"

/**
 * Whether the browser is still signed in as the person of the screen: another tab can change that, and what is read
 * would then be kept as theirs. Rejects when the API does not tell.
 */
export function confirmLiveAccount(client: QueryClient): Promise<AccessAnswer> {
  return answerOf(client, () => isSameAccount(client))
}

/**
 * The same, and that the session is still served to the person. An `EventSource` does not tell why it was refused, so
 * this asks the way the screens do, and what they already show for a lost access comes from the same answers.
 */
export function confirmLiveAccess(client: QueryClient, { slug, sessionId }: LivePlace): Promise<AccessAnswer> {
  return answerOf(client, async () => {
    if (!(await isSameAccount(client))) return false
    const session = await client.fetchQuery({ ...sessionQuery(slug, sessionId), staleTime: 0 })
    return session !== null
  })
}

async function answerOf(client: QueryClient, isAllowed: () => Promise<boolean>): Promise<AccessAnswer> {
  try {
    return (await isAllowed()) ? "allowed" : "denied"
  } catch (error) {
    if (error instanceof AccountChangedError) return "denied"
    if (!isSessionOver(error)) throw error
    void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
    return "denied"
  }
}

async function isSameAccount(client: QueryClient): Promise<boolean> {
  const access = client.getQueryData(accessQuery.queryKey)
  if (access?.status !== "signed_in") return false
  await confirmAccount(client, access.account.email)
  // A sign-out on this tab meanwhile emptied the cache, which a read would fill again.
  return isStillSignedIn(client, access.account.email)
}
