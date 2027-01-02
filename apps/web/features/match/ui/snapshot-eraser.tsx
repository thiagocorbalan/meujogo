"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { accessQuery } from "../../access/access-query"
import { followErasedAccounts } from "./erased-account"
import { forgetDeviceAccount } from "./match-snapshots"

/**
 * On every screen: a session that is over, or an app without the screen for them, leaves no match on the device. An
 * account deleted in another tab leaves nothing.
 */
export function SnapshotEraser() {
  const queryClient = useQueryClient()
  const isShellOn = process.env.OFFLINE_SHELL === "on"

  useEffect(() => followErasedAccounts(queryClient), [queryClient])

  useEffect(() => {
    if (!isShellOn) return void forgetDeviceAccount()
    const [root] = accessQuery.queryKey
    let accountId: string | undefined
    function follow() {
      const access = queryClient.getQueryData(accessQuery.queryKey)
      if (access?.status === "signed_out") return void forgetDeviceAccount()
      if (access?.status !== "signed_in" || access.account.id === accountId) return
      // The matches of who is signed in now are not for this page to erase.
      if (accountId !== undefined) void forgetDeviceAccount(accountId)
      accountId = access.account.id
    }
    follow()
    return queryClient.getQueryCache().subscribe(({ type, query }) => (type === "updated" && query.queryKey[0] === root ? follow() : undefined))
  }, [isShellOn, queryClient])

  return null
}
