import { authClient } from "../../lib/auth-client"
import { clearPendingCode } from "../sign-in/pending-code"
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
  clearPendingCode()
  clearLastGroup()
  leaveApp()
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
