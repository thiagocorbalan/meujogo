"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter, useSelectedLayoutSegments } from "next/navigation"
import { BottomNav, NAV_ITEMS } from "@meujogo/ui/components/mj/bottom-nav"
import { RootHeader } from "@meujogo/ui/components/mj/header"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { ApiError } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { saveLastGroup } from "../access/last-group"
import type { Account } from "../access/resolve-redirect"
import { groupQuery } from "./group-queries"
import { GroupSwitcherSheet } from "./group-switcher-sheet"
import { locate, tabPath, type TabId } from "./tabs"
import { UnavailableGroup } from "./unavailable-group"

/** Everything below `/g/[slug]`. It only picks what to show: the API decides who reads the group. */
export function GroupShell({ children }: { children: ReactNode }) {
  const { slug } = useParams<{ slug: string }>()
  const { tab, isRoot } = locate(useSelectedLayoutSegments())
  const { access } = useAccess()
  if (access.status !== "signed_in") return null

  const group = access.groups.find((candidate) => candidate.slug === slug)
  if (!group) return <UnavailableGroup groups={access.groups} tab={tab} />
  return (
    <OpenGroup group={group} groups={access.groups} account={access.account} tab={tab} isRoot={isRoot}>
      {children}
    </OpenGroup>
  )
}

type OpenGroupProps = {
  group: GroupSummary
  groups: GroupSummary[]
  account: Account
  tab: TabId
  isRoot: boolean
  children: ReactNode
}

function OpenGroup({ group, groups, account, tab, isRoot, children }: OpenGroupProps) {
  const { error } = useQuery(groupQuery(group.slug))

  useEffect(() => saveLastGroup(group.slug), [group.slug])

  // The list can be older than a suspension or a removal.
  if (error instanceof ApiError && error.status === 404) return <UnavailableGroup groups={groups} tab={tab} />
  if (!isRoot) return children
  return (
    <TabFrame group={group} groups={groups} account={account} tab={tab}>
      {children}
    </TabFrame>
  )
}

function TabFrame({ group, groups, account, tab, children }: Omit<OpenGroupProps, "isRoot">) {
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
  return <p className="min-h-5">{data?.season.name}</p>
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
