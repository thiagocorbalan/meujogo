"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter, useSelectedLayoutSegments } from "next/navigation"
import { BottomNav, NAV_ITEMS } from "@meujogo/ui/components/mj/bottom-nav"
import { RootHeader } from "@meujogo/ui/components/mj/header"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { saveLastGroup } from "../access/last-group"
import type { Account } from "../access/resolve-redirect"
import { groupQuery } from "./group-queries"
import { GroupSwitcherSheet } from "./group-switcher-sheet"
import { seasonTitle } from "./season-title"
import { locate, tabPath, type TabId } from "./tabs"
import { UnavailableGroup } from "./unavailable-group"
import { useCurrentGroup } from "./use-current-group"

/** Everything below `/g/[slug]`. It only picks what to show: the API decides who reads the group. */
export function GroupShell({ children }: { children: ReactNode }) {
  const { tab, isRoot } = locate(useSelectedLayoutSegments())
  const { slug, group, signedIn } = useCurrentGroup()
  const { data: detail } = useQuery({ ...groupQuery(slug), enabled: group !== undefined })
  // The list can be older than a suspension or a removal.
  const openGroup = detail === null ? undefined : group
  const openSlug = openGroup?.slug

  useEffect(() => {
    if (openSlug) saveLastGroup(openSlug)
  }, [openSlug])

  if (!signedIn) return null
  if (!openGroup) return <UnavailableGroup groups={signedIn.groups} tab={tab} />
  if (!isRoot) return children
  return (
    <TabFrame group={openGroup} groups={signedIn.groups} account={signedIn.account} tab={tab}>
      {children}
    </TabFrame>
  )
}

type TabFrameProps = {
  group: GroupSummary
  groups: GroupSummary[]
  account: Account
  tab: TabId
  children: ReactNode
}

function TabFrame({ group, groups, account, tab, children }: TabFrameProps) {
  const router = useRouter()
  const hasScrolled = useHasScrolled()
  const [isSwitching, setIsSwitching] = useState(false)
  const items = NAV_ITEMS.map((item) => ({ ...item, href: tabPath(group.slug, item.id) }))
  const title = items.find((item) => item.id === tab)?.label

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <RootHeader
        sticky
        collapsed={hasScrolled}
        brand={tab === "home" ? "primary" : "symbol"}
        group={group.name}
        onSwitchGroup={() => setIsSwitching(true)}
        avatar={
          <PlayerAvatar initials={initialsOf(account.name || account.email)} photo={account.image ?? undefined} size={32} />
        }
        onProfile={() => router.push("/account")}
        title={title}
        meta={<SeasonName slug={group.slug} />}
      />
      <main className="flex flex-1 flex-col px-4 pt-6 pb-6">{children}</main>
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
  if (isPending) return <Skeleton role="status" aria-label="Carregando a temporada" className="h-5 w-32" />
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
