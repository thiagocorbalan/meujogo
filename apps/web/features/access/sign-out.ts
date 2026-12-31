import type { QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { warnAccountChanged } from "../../lib/account-notice"
import { isSessionOver } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { sendBeforeLeaving } from "../match/ui/kept-commands"
import { forgetDeviceAccount } from "../match/ui/match-snapshots"
import { clearPendingCode } from "../sign-in/pending-code"
import { accessQuery, confirmAccount } from "./access-query"
import { clearLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"

export type SignOutFailure =
  | { kind: "no_answer" }
  | { kind: "refused"; text: string }
  /** A notice already tells it, and the session of the other account goes on. */
  | { kind: "account_changed" }
  /** What the person marked is still only on this device. */
  | { kind: "unsent"; count: number }

/** Leaves the app once the session of this account is over; otherwise tells why it is not. */
export async function signOut(client: QueryClient, accountId: string, { leavesUnsent = false } = {}): Promise<SignOutFailure | null> {
  try {
    await confirmAccount(client, accountId, null)
  } catch (error) {
    if (error instanceof AccountChangedError) {
      warnAccountChanged("A sessão dela continua aberta.")
      return { kind: "account_changed" }
    }
    if (!isSessionOver(error)) return { kind: "no_answer" }
    await forgetAccount()
    return null
  }
  const count = leavesUnsent ? 0 : await sendBeforeLeaving(client, accountId)
  if (count > 0) return { kind: "unsent", count }
  const failure = await endSession()
  if (failure === null) await forgetAccount()
  return failure
}

/** For a session that is already over: this browser keeps nothing of the account, except what it still has to send. */
export async function forgetAccount(): Promise<void> {
  clearStorage()
  // Leaving would interrupt it.
  await forgetDeviceAccount()
  leaveApp()
}

/** The same, but in this document, so that a notice about why the session is over stays on the screen. */
export function forgetSignedOutAccount(client: QueryClient): void {
  clearStorage()
  void forgetDeviceAccount()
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
