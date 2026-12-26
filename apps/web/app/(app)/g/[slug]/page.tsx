"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { useAccess } from "../../../../features/access/access-query"
import { SignOutButton } from "../../../../features/access/sign-out-button"

export default function Page() {
  const { slug } = useParams<{ slug: string }>()
  const { access } = useAccess()
  if (access.status !== "signed_in") return null

  const group = access.groups.find((candidate) => candidate.slug === slug)
  return (
    <main className="flex min-h-svh flex-col p-4">
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyTitle>
            <h1>{group ? group.name : "Este grupo está indisponível."}</h1>
          </EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          {group ? (
            <SignOutButton />
          ) : (
            <Link href="/" className={buttonVariants()}>
              Ver meus grupos
            </Link>
          )}
        </EmptyContent>
      </Empty>
    </main>
  )
}
