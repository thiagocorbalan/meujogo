"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useAccess } from "../../access/access-query"
import { forgetEverySnapshot } from "../adapters/device-snapshots"
import { followMatches, tidySnapshots } from "./match-snapshots"

/** Keeps the matches that open without network, only in an app that has the screen for that. */
export function SnapshotKeeper() {
  const queryClient = useQueryClient()
  const { access, isConfirmed } = useAccess()
  const isShellOn = process.env.OFFLINE_SHELL === "on"
  const isSignedOut = access.status === "signed_out"
  const accountId = access.status === "signed_in" ? access.account.id : null
  const groups = access.status === "signed_in" && isConfirmed ? access.groups : null

  useEffect(() => {
    if (!isShellOn || isSignedOut) void forgetEverySnapshot()
  }, [isShellOn, isSignedOut])

  useEffect(() => {
    if (isShellOn && accountId !== null) return followMatches(queryClient, accountId)
  }, [isShellOn, accountId, queryClient])

  useEffect(() => {
    if (isShellOn && accountId !== null && groups) void tidySnapshots(accountId, groups.map(({ id }) => id))
  }, [isShellOn, accountId, groups])

  return null
}
