"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GroupSummary } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { useAccess } from "../access/access-query"

/** Gives the screen the group of the address, as the person sees it. */
export function GroupScreen({ children }: { children: (group: GroupSummary) => ReactNode }) {
  const { slug } = useParams<{ slug: string }>()
  const { access } = useAccess()
  if (access.status !== "signed_in") return null

  const group = access.groups.find((candidate) => candidate.slug === slug)
  return group ? children(group) : <GroupUnavailable />
}

export function GroupUnavailable() {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyTitle>
            <h1>Este grupo está indisponível.</h1>
          </EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/" className={buttonVariants()}>
            Ver meus grupos
          </Link>
        </EmptyContent>
      </Empty>
    </main>
  )
}

export function canManagePlayers({ role }: GroupSummary): boolean {
  return role === "owner" || role === "admin"
}
