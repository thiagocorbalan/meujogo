"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { accessQuery } from "../../access/access-query"
import { forgetDeviceAccount } from "./match-snapshots"

/** On every screen: a session that is over, or an app without the screen for them, leaves no match on the device. */
export function SnapshotEraser() {
  const queryClient = useQueryClient()
  const isShellOn = process.env.OFFLINE_SHELL === "on"

  useEffect(() => {
    if (!isShellOn) return void forgetDeviceAccount()
    const [root] = accessQuery.queryKey
    /** The last one of this page. Another tab may have signed in somebody else, whose matches are not for it to erase. */
    let accountId: string | undefined
    function follow() {
      const access = queryClient.getQueryData(accessQuery.queryKey)
      if (access?.status === "signed_in") accountId = access.account.id
      if (access?.status === "signed_out") void forgetDeviceAccount(accountId)
    }
    follow()
    return queryClient.getQueryCache().subscribe(({ type, query }) => (type === "updated" && query.queryKey[0] === root ? follow() : undefined))
  }, [isShellOn, queryClient])

  return null
}
