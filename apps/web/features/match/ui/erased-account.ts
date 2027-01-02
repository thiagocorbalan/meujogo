import type { QueryClient } from "@tanstack/react-query"
import { isStillSignedIn } from "../../access/access-query"
import { forgetSignedOutAccount } from "../../access/sign-out"
import { eraseFromDevice, onErasedElsewhere, tellOtherTabs } from "../adapters/erased-accounts"
import { closeCommands } from "./kept-commands"

/** How long who deleted the account waits for the device. */
const ERASING_LIMIT_MS = 5_000

/** The account does not exist any more, so nothing of it stays, not even what was to be sent. A device that fails holds nobody. */
export async function eraseAccount(queryClient: QueryClient, accountId: string): Promise<void> {
  closeCommands(queryClient, accountId)
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, ERASING_LIMIT_MS)))
  await Promise.race([eraseFromDevice(accountId).catch(() => {}), limit])
  clearTimeout(timer)
  tellOtherTabs(accountId)
}

/** An account that was deleted in another tab leaves this one too. Returns what stops it. */
export function followErasedAccounts(queryClient: QueryClient): () => void {
  return onErasedElsewhere((accountId) => {
    if (!isStillSignedIn(queryClient, accountId)) return
    forgetSignedOutAccount(queryClient)
    // What was marked here after the other tab erased it.
    eraseFromDevice(accountId).catch(() => {})
  })
}
