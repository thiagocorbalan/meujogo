"use client"

import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { checkAccountChange, useAccess } from "../access/access-query"
import { useBackToTab, useRestoredPage } from "../access/back-to-page"
import { LoadingScreen } from "../access/loading-spinner"
import { groupQuery } from "../group-shell/group-queries"
import { LoadError } from "../group-shell/load-error"
import type { Snapshot } from "../match/application/match-snapshot"
import type { MatchPlace } from "../match/ui/match-queries"
import { OpenMatch } from "../match/ui/match-screen"
import { forgetDeviceAccount, forgetSnapshotsOfGroup, hasLeftDevice, isGroupRefused, restoreMatch } from "../match/ui/match-snapshots"
import { PendingSender } from "../match/ui/pending-sender"
import { SnapshotKeeper } from "../match/ui/snapshot-keeper"
import { NavigationContext } from "../navigation/navigation"
import { useHeldNavigation } from "./use-held-navigation"

type MatchShellProps = { reload?: () => void }

/** What a match shows when the page itself could not be read. It is one page for every match, so the address says which. */
export function MatchShell({ reload = () => window.location.reload() }: MatchShellProps) {
  const queryClient = useQueryClient()
  const [snapshot, setSnapshot] = useState<Snapshot | null>()

  useEffect(() => {
    const place = placeAt(window.location.pathname)
    void (place ? restoreMatch(queryClient, place) : Promise.resolve(null)).then(setSnapshot)
  }, [queryClient])

  if (snapshot === undefined) return <LoadingScreen />
  if (snapshot) return <KeptMatch snapshot={snapshot} reload={reload} />
  return <NoMatch reload={reload} />
}

/** There is nothing to show in place of the page, so the worker is asked to wait for it for as long as it takes. */
function NoMatch({ reload }: { reload: () => void }) {
  const [isWaiting, setIsWaiting] = useState(false)

  function retry() {
    setIsWaiting(true)
    navigator.serviceWorker?.controller?.postMessage("wait-for-page")
    reload()
  }

  if (isWaiting) return <LoadingScreen />
  return (
    <main className="flex min-h-svh flex-col p-4">
      <LoadError onRetry={retry} />
    </main>
  )
}

function placeAt(pathname: string): MatchPlace | null {
  const [, slug, sessionId, matchId] = /^\/g\/([\w-]+)\/sessions\/([\w-]+)\/matches\/([\w-]+)$/.exec(pathname) ?? []
  return slug && sessionId && matchId ? { slug, sessionId, matchId } : null
}

type KeptMatchProps = { snapshot: Snapshot; reload: () => void }

/** The match goes on from what was kept, until the API says who the person is and what they can see. */
function KeptMatch({ snapshot: { accountId, matchId, session, group: kept }, reload }: KeptMatchProps) {
  const { slug } = kept
  const { access } = useAccess()
  const { data: detail } = useQuery(groupQuery(slug))
  const isForbidden = useIsGroupRefused(slug)
  const isRestored = useIsRestored(accountId, reload)
  const { navigation, holdLink } = useHeldNavigation()
  const isSignedOut = access.status === "signed_out"
  const isSameAccount = access.status === "signed_in" && access.account.id === accountId
  const group = isSameAccount && detail !== null && !isForbidden ? access.groups.find(({ id }) => id === kept.id) : undefined
  const isRefused = group === undefined

  useEffect(() => {
    if (!isRefused) return
    // The page of the server says it better, and has the way out.
    void (isSameAccount ? forgetSnapshotsOfGroup(slug) : forgetDeviceAccount(isSignedOut ? undefined : accountId)).then(reload)
  }, [isRefused, isSameAccount, isSignedOut, accountId, slug, reload])

  if (!group || isRestored) return <LoadingScreen />
  return (
    <NavigationContext value={navigation}>
      <div onClickCapture={holdLink}>
        <OpenMatch place={{ slug, sessionId: session.id, matchId }} group={{ ...group, slug }} accountId={accountId} />
      </div>
      <PendingSender />
      <SnapshotKeeper />
    </NavigationContext>
  )
}

function useIsGroupRefused(slug: string): boolean {
  const queryClient = useQueryClient()
  const subscribe = useCallback((listener: () => void) => queryClient.getQueryCache().subscribe(listener), [queryClient])
  const isRefused = () => isGroupRefused(queryClient, slug)
  return useSyncExternalStore(subscribe, isRefused, isRefused)
}

/** Meanwhile somebody else may have signed in. With no network, only the device knows, and the page starts over by it. */
function useIsRestored(accountId: string, reload: () => void): boolean {
  const queryClient = useQueryClient()
  const [hasLeft, setHasLeft] = useState(false)
  useBackToTab(
    useCallback(() => {
      void checkAccountChange(queryClient)
      void hasLeftDevice(accountId).then((left) => (left ? setHasLeft(true) : undefined))
    }, [queryClient, accountId])
  )
  useEffect(() => {
    if (hasLeft) reload()
  }, [hasLeft, reload])
  const startOver = useCallback(() => {
    reload()
    return new Promise<void>(() => {})
  }, [reload])
  return useRestoredPage(true, startOver) || hasLeft
}
