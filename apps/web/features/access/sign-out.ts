import type { QueryClient } from "@tanstack/react-query"
import { authClient } from "../../lib/auth-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { accessQuery } from "./access-query"
import { clearLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"

export type SignOutFailure = { kind: "no_answer" } | { kind: "refused"; text: string }

/** Leaves the app once the session is over; otherwise tells why it is not. */
export async function signOut(): Promise<SignOutFailure | null> {
  const failure = await endSession()
  if (failure === null) forgetAccount()
  return failure
}

/** For a session that is already over: this browser keeps nothing of the account. */
export function forgetAccount(): void {
  clearStorage()
  leaveApp()
}

/** The same, but in this document, so that a notice about why the session is over stays on the screen. */
export function forgetSignedOutAccount(client: QueryClient): void {
  clearStorage()
  client.setQueryData(accessQuery.queryKey, { status: "signed_out" })
  client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== accessQuery.queryKey[0] })
}

function clearStorage(): void {
  clearPendingCode()
  clearLastGroup()
}

async function endSession(): Promise<SignOutFailure | null> {
  try {
    const { error } = await authClient.signOut()
    if (!error) return null
    return error.message ? { kind: "refused", text: error.message } : { kind: "no_answer" }
  } catch {
    return { kind: "no_answer" }
  }
}
