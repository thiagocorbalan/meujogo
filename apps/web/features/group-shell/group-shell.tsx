"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter, useSelectedLayoutSegments } from "next/navigation"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { BottomNav, NAV_ITEMS } from "@meujogo/ui/components/mj/bottom-nav"
import { RootHeader } from "@meujogo/ui/components/mj/header"
import { cn } from "@meujogo/ui/lib/utils"
import { useAccess } from "../access/access-query"
import { AccountAvatar } from "../access/account-avatar"
import { saveLastGroup } from "../access/last-group"
import { LoadingScreen } from "../access/loading-spinner"
import type { Account } from "../access/resolve-redirect"
import { useShowsDayRanking } from "../sessions/day-ranking-queries"
import { crestColors } from "./crest-colors"
import { groupQuery } from "./group-queries"
import { GroupSwitcherSheet } from "./group-switcher-sheet"
import { LoadError } from "./load-error"
import { seasonTitle } from "./season-title"
import { TabMetaLoading, TabMetaSlot } from "./tab-meta"
import { gameIdOf, locate, tabPath, type TabId } from "./tabs"
import { UnavailableGroup } from "./unavailable-group"
import { useCurrentGroup } from "./use-current-group"

/** Everything below `/g/[slug]`. It only picks what to show: the API decides who reads the group. */
export function GroupShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const segments = useSelectedLayoutSegments()
  const { tab, isRoot } = locate(segments)
  const { slug, currentSlug, group, signedIn } = useCurrentGroup()
  const isSignedIn = signedIn !== undefined
  const { data: detail, error, refetch } = useQuery({ ...groupQuery(slug), enabled: isSignedIn })
  const { isReloading } = useAccess()
  // The list can be older than a suspension or a removal.
  const openGroup = detail === null ? undefined : group
  const openId = openGroup?.id

  const hasMoved = currentSlug !== slug
  const screen = [slug, ...segments].join("/")
  const [shownScreen, setShownScreen] = useState<string | null>(null)
  const isShown = shownScreen === screen
  if (openGroup && !hasMoved && !isShown) setShownScreen(screen)
  // Changing the address starts the screen over. One that was already open can have something typed on it, and
  // it works at the old address, so it keeps it until the person goes somewhere else.
  const isHeld = isShown && !isRoot

  useEffect(() => {
    if (openId) saveLastGroup(openId)
  }, [openId])

  useEffect(() => {
    // The query stays mounted from one screen to the next, so an old answer would never be read again.
    if (isSignedIn) void queryClient.prefetchQuery(groupQuery(slug))
  }, [isSignedIn, screen, slug, queryClient])

  useEffect(() => {
    if (hasMoved && !isHeld) router.replace(currentPathAt(currentSlug))
  }, [hasMoved, isHeld, currentSlug, router])

  if (!signedIn) return null
  if (hasMoved && !isShown) return <LoadingScreen />
  if (openGroup) {
    if (!isRoot) return children
    return (
      <TabFrame group={openGroup} groups={signedIn.groups} account={signedIn.account} tab={tab} gameId={gameIdOf(segments)}>
        {children}
      </TabFrame>
    )
  }
  if (detail === undefined) return error ? <GroupLoadError onRetry={() => void refetch()} /> : <LoadingScreen />
  // The API serves a group that the list, still on its way, does not have yet.
  if (detail && isReloading) return <LoadingScreen />
  return <UnavailableGroup groups={signedIn.groups} tab={tab} />
}

/** The same place at another address of the group. */
function currentPathAt(slug: string): string {
  const { pathname, search, hash } = window.location
  return pathname.replace(/^\/g\/[^/]+/, `/g/${slug}`) + search + hash
}

function GroupLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <LoadError onRetry={onRetry} />
    </main>
  )
}

type TabFrameProps = {
  group: GroupSummary
  groups: GroupSummary[]
  account: Account
  tab: TabId
  /** Of the screen of a game. */
  gameId: string | undefined
  children: ReactNode
}

function TabFrame({ group, groups, account, tab, gameId, children }: TabFrameProps) {
  const router = useRouter()
  const hasScrolled = useHasScrolled()
  const hasOwnTop = useShowsDayRanking(group.slug, gameId)
  const [isSwitching, setIsSwitching] = useState(false)
  const [metaSlot, setMetaSlot] = useState<HTMLElement | null>(null)
  const items = NAV_ITEMS.map((item) => ({ ...item, href: tabPath(group.slug, item.id) }))
  const title = items.find((item) => item.id === tab)?.label

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      {hasOwnTop ? null : (
        <RootHeader
          sticky
          collapsed={hasScrolled}
          group={group.name}
          crest={
            <GroupCrest
              name={group.name}
              emblem={group.emblemUrl}
              {...crestColors(group.accentColor)}
              size={24}
            />
          }
          onSwitchGroup={() => setIsSwitching(true)}
          avatar={<AccountAvatar account={account} />}
          onProfile={() => router.push("/account")}
          title={title}
          meta={tab === "ranking" ? <div ref={setMetaSlot} className="min-h-5" /> : <SeasonName slug={group.slug} />}
        />
      )}
      <main className={cn("flex flex-1 flex-col", !hasOwnTop && "px-4 pt-6 pb-6")}>
        <TabMetaSlot value={metaSlot}>{children}</TabMetaSlot>
      </main>
      <BottomNav active={tab} items={items} linkComponent={Link} className="sticky bottom-0 z-30" />
      <GroupSwitcherSheet
        groups={groups}
        currentSlug={group.slug}
        tab={tab}
        open={isSwitching}
        onOpenChange={setIsSwitching}
      />
    </div>
  )
}

function SeasonName({ slug }: { slug: string }) {
  const { data, isPending } = useQuery(groupQuery(slug))
  if (isPending) return <TabMetaLoading />
  // A line of its own even when the season is missing, so the content below never jumps.
  return <p className="min-h-5">{data ? seasonTitle(data.season.name) : null}</p>
}

function useHasScrolled(): boolean {
  return useSyncExternalStore(
    subscribeToScroll,
    () => window.scrollY > 0,
    () => false
  )
}

function subscribeToScroll(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true })
  return () => window.removeEventListener("scroll", onChange)
}
