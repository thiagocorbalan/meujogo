"use client"

import { Fragment, useCallback, useEffect, type ReactNode } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { usePathname, useRouter } from "next/navigation"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { accessQuery, checkAccountChange, useAccess } from "./access-query"
import { useBackToTab, useRestoredPage } from "./back-to-page"
import { readLastGroup } from "./last-group"
import { LoadingScreen } from "./loading-spinner"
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
export function AccessGate({
  next = null,
  fallback = <LoadingScreen />,
  contentOnError = false,
  children: screens,
}: AccessGateProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { access, hasFailed, reload } = useAccess()
  const isSignedIn = access.status === "signed_in"
  // What is typed or marked on the screens belongs to the account, and goes away with it.
  const children = <Fragment key={isSignedIn ? access.account.id : null}>{screens}</Fragment>
  useAccountChangeCheck()
  const isHidden = useAccessRestored(isSignedIn)
  const isLeaving = resolveRedirect({ access, pathname, next }) !== null

  useEffect(() => {
    if (!isLeaving) return
    // The address bar and the storage only exist in the browser, so they are read here and not while rendering.
    const { search } = window.location
    const destination = resolveRedirect({ access, pathname, search, next, lastGroup: readLastGroup() })
    if (destination) router.replace(destination)
  }, [isLeaving, access, pathname, next, router])

  useEffect(() => {
    if (isSignedIn) clearPendingCode()
  }, [isSignedIn])

  if (isHidden || isLeaving) return fallback
  // Once a failure put the content on screen, a refresh must not take it away.
  if (contentOnError && hasFailed) return children
  if (access.status === "loading") return fallback
  if (access.status === "error") return <AccessError onRetry={reload} />
  return children
}

/** Another tab can sign somebody else in, long before the access of this one is old enough to be read again. */
function useAccountChangeCheck(): void {
  const queryClient = useQueryClient()
  useBackToTab(useCallback(() => void checkAccountChange(queryClient), [queryClient]))
}

function useAccessRestored(isSignedIn: boolean): boolean {
  const queryClient = useQueryClient()
  return useRestoredPage(isSignedIn, useCallback(() => readFromNothing(queryClient, isSignedIn), [queryClient, isSignedIn]))
}

async function readFromNothing(client: QueryClient, wasSignedIn: boolean): Promise<void> {
  const { queryKey } = accessQuery
  if (!wasSignedIn) return client.refetchQueries({ queryKey })
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKey[0] })
  await client.resetQueries({ queryKey })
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
