"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { LoadingScreen } from "../access/loading-spinner"
import { groupQuery } from "../group-shell/group-queries"
import { LoadError } from "../group-shell/load-error"
import { forgetEverySnapshot, forgetSnapshots, type Snapshot } from "../match/adapters/device-snapshots"
import type { MatchPlace } from "../match/ui/match-queries"
import { OpenMatch } from "../match/ui/match-screen"
import { restoreMatch } from "../match/ui/match-snapshots"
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
  return (
    <main className="flex min-h-svh flex-col p-4">
      <LoadError onRetry={reload} />
    </main>
  )
}

function placeAt(pathname: string): MatchPlace | null {
  const [, slug, sessionId, matchId] = /^\/g\/([^/]+)\/sessions\/([^/]+)\/matches\/([^/]+)$/.exec(pathname) ?? []
  return slug && sessionId && matchId ? { slug: decodeURIComponent(slug), sessionId, matchId } : null
}

type KeptMatchProps = { snapshot: Snapshot; reload: () => void }

/** The match goes on from what was kept, until the API says who the person is and what they can see. */
function KeptMatch({ snapshot: { accountId, matchId, session, group: kept }, reload }: KeptMatchProps) {
  const { slug } = kept
  const { access } = useAccess()
  const { data: detail } = useQuery(groupQuery(slug))
  const { navigation, holdLink } = useHeldNavigation()
  const isSameAccount = access.status === "signed_in" && access.account.id === accountId
  const group = isSameAccount && detail !== null ? access.groups.find(({ id }) => id === kept.id) : undefined
  const isRefused = group === undefined

  useEffect(() => {
    if (!isRefused) return
    const forgetting = isSameAccount ? forgetSnapshots((one) => one.group.id === kept.id) : forgetEverySnapshot()
    // The page of the server says it better, and has the way out.
    void forgetting.catch(() => {}).then(reload)
  }, [isRefused, isSameAccount, kept.id, reload])

  if (!group) return <LoadingScreen />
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
