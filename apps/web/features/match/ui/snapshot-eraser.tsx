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
    const isSignedOut = () => queryClient.getQueryData(accessQuery.queryKey)?.status === "signed_out"
    if (isSignedOut()) void forgetDeviceAccount()
    return queryClient.getQueryCache().subscribe(({ type, query }) => {
      if (type === "updated" && query.queryKey[0] === root && isSignedOut()) void forgetDeviceAccount()
    })
  }, [isShellOn, queryClient])

  return null
}
