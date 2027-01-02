import type { QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { warnAccountChanged } from "../../lib/account-notice"
import { isSessionOver } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { accessQuery, confirmAccount, isAnotherSignedIn } from "./access-query"
import type { DeviceAccount } from "./device-account"
import { clearLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"

export type SignOutFailure =
  | { kind: "no_answer" }
  | { kind: "refused"; text: string }
  /** A notice already tells it, and the session of the other account goes on. */
  | { kind: "account_changed" }
  /** What the person marked is still only on this device. */
  | { kind: "unsent"; count: number }

type SigningOut = {
  client: QueryClient
  accountId: string
  device: DeviceAccount
  /** The person was already asked about it. */
  leavesUnsent?: boolean
}

/** Leaves the app once the session of this account is over; otherwise tells why it is not. */
export async function signOut(leaving: SigningOut): Promise<SignOutFailure | null> {
  const stay = leaving.device.holdNotices(leaving.client)
  const failure = await leave(leaving)
  if (failure) stay()
  return failure
}

async function leave({ client, accountId, device, leavesUnsent = false }: SigningOut): Promise<SignOutFailure | null> {
  try {
    await confirmAccount(client, accountId, null)
  } catch (error) {
    if (error instanceof AccountChangedError) {
      warnAccountChanged("A sessão dela continua aberta.")
      return { kind: "account_changed" }
    }
    if (!isSessionOver(error)) return { kind: "no_answer" }
    await forgetAccount(device, accountId)
    return null
  }
  // What the device did not tell stays on it, so only what is known is worth a question.
  const { count } = leavesUnsent ? { count: 0 } : await device.sendBeforeLeaving(client, accountId)
  if (count > 0) return { kind: "unsent", count }
  const failure = await endSession()
  if (failure === null) await forgetAccount(device, accountId)
  return failure
}

/** For a session that is already over: this browser keeps nothing of the account, except what it still has to send. */
export async function forgetAccount(device: DeviceAccount, accountId: string): Promise<void> {
  clearStorage()
  // Leaving would interrupt it.
  await device.forget(accountId)
  leaveApp()
}

/** Only for an account that the API said it deleted. Somebody else who signed in meanwhile stays in the app. */
export async function forgetDeletedAccount(client: QueryClient, device: DeviceAccount, accountId: string): Promise<void> {
  // Leaving would interrupt it.
  await device.erase(client, accountId)
  if (isAnotherSignedIn(client, accountId)) return
  clearStorage()
  leaveApp()
}

/** For a session that is over too, but in this document, so that a notice about why the session is over stays on the screen. */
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
