"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { useAccess } from "./access-query"
import { LoadingSpinner } from "./loading-spinner"
import { resolveRedirect } from "./resolve-redirect"

type AccessGateProps = {
  /** Where to go after sign-in; an unsafe value is ignored. */
  next?: string | null
  /** Shown while loading and while a redirect is on its way. */
  fallback?: ReactNode
  /** Shows the content, instead of the failure, when the access cannot be loaded. */
  contentOnError?: boolean
  children?: ReactNode
}

/** Picks the screen for the person. It protects no data: the API does that on every route. */
export function AccessGate({ next = null, fallback = <AccessLoading />, contentOnError = false, children }: AccessGateProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { access, hasFailed, reload } = useAccess()
  const destination = resolveRedirect({ access, pathname, next })

  useEffect(() => {
    if (destination) router.replace(destination)
  }, [destination, router])

  if (destination) return fallback
  // Once a failure put the content on screen, a refresh must not take it away.
  if (contentOnError && hasFailed) return children
  if (access.status === "loading") return fallback
  if (access.status === "error") return <AccessError onRetry={reload} />
  return children
}

function AccessLoading() {
  return (
    <main className="flex min-h-svh items-center justify-center">
      <LoadingSpinner className="size-8 text-ink" />
    </main>
  )
}

function AccessError({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="flex min-h-svh flex-col p-4">
      <Empty role="alert" className="bg-transparent">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon path={iconPath("error")} className="text-error-ink" />
          </EmptyMedia>
          <EmptyTitle>{CONNECTION_ERROR_TEXT}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={onRetry}>Tentar de novo</Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}
