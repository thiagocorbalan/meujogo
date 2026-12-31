import { useState } from "react"
import { toast, toastFailure } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useDeviceAccount } from "./device-account"
import { signOut } from "./sign-out"

const NEEDS_INTERNET = "Precisa de internet para sair da conta."
const NOTICE = "sign-out"

/** Signs the account out, and asks before leaving behind what it marked and did not send. */
export function useSignOut(accountId: string, { onStay }: { onStay?: () => void } = {}) {
  const queryClient = useQueryClient()
  const device = useDeviceAccount()
  /** Stays so after it works, because the browser still takes a moment to open the sign-in. */
  const [isLeaving, setIsLeaving] = useState(false)
  const [unsentCount, setUnsentCount] = useState(0)

  async function leave(options?: { leavesUnsent: boolean }): Promise<void> {
    setIsLeaving(true)
    const failure = await signOut({ client: queryClient, accountId, device, ...options })
    if (failure === null) return
    setIsLeaving(false)
    onStay?.()
    setUnsentCount(failure.kind === "unsent" ? failure.count : 0)
    if (failure.kind === "refused") toast.error(failure.text, { id: NOTICE })
    if (failure.kind === "no_answer") toastFailure(NEEDS_INTERNET, { id: NOTICE })
  }

  return {
    isLeaving,
    leave: () => void leave(),
    /** Of what did not go. 0 while there is nothing to ask. */
    unsentCount,
    leaveUnsent: () => void leave({ leavesUnsent: true }),
    stay: () => setUnsentCount(0),
  }
}
