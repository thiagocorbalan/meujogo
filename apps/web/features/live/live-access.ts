import type { QueryClient } from "@tanstack/react-query"
import { isSessionOver, NetworkError } from "../../lib/api-client"
import { AccountChangedError, AccountNotConfirmedError } from "../../lib/account-errors"
import { accessQuery, confirmAccount, isStillSignedIn } from "../access/access-query"
import { sessionQuery } from "../sessions/session-queries"
import type { LivePlace } from "./live-query-keys"

/** `unreachable` is without a connection, and `unknown` is when the API answers something else. */
export type AccessAnswer = "allowed" | "denied" | "unreachable" | "unknown"

type OnSessionOver = () => void

/**
 * Whether the browser is still signed in as the person of the screen: another tab can change that, and what is read
 * would then be kept as theirs.
 */
export function confirmLiveAccount(client: QueryClient, onSessionOver: OnSessionOver): Promise<AccessAnswer> {
  return answerOf(() => isSameAccount(client), onSessionOver)
}

/**
 * The same, and that the session is still served to the person. An `EventSource` does not tell why it was refused, so
 * this asks the way the screens do, and what they already show for a lost access comes from the same answers.
 */
export function confirmLiveAccess(
  client: QueryClient,
  { slug, sessionId }: LivePlace,
  onSessionOver: OnSessionOver
): Promise<AccessAnswer> {
  return answerOf(async () => {
    if (!(await isSameAccount(client))) return false
    const session = await client.fetchQuery({ ...sessionQuery(slug, sessionId), staleTime: 0 })
    return session !== null
  }, onSessionOver)
}

async function answerOf(isAllowed: () => Promise<boolean>, onSessionOver: OnSessionOver): Promise<AccessAnswer> {
  try {
    return (await isAllowed()) ? "allowed" : "denied"
  } catch (error) {
    if (error instanceof AccountChangedError) return "denied"
    if (!isSessionOver(error)) return isUnreachable(error) ? "unreachable" : "unknown"
    onSessionOver()
    return "denied"
  }
}

function isUnreachable(error: unknown): boolean {
  const cause = error instanceof AccountNotConfirmedError ? error.cause : error
  // What `fetch` rejects with, as the sign-in client passes it on.
  return cause instanceof NetworkError || cause instanceof TypeError
}

async function isSameAccount(client: QueryClient): Promise<boolean> {
  const access = client.getQueryData(accessQuery.queryKey)
  if (access?.status !== "signed_in") return false
  await confirmAccount(client, access.account.email, null)
  // A sign-out on this tab meanwhile emptied the cache, which a read would fill again.
  return isStillSignedIn(client, access.account.email)
}
