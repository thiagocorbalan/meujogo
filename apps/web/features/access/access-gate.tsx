"use client"

import { Fragment, useEffect, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { flushSync } from "react-dom"
import { usePathname, useRouter } from "next/navigation"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { accessQuery, checkAccountChange, useAccess } from "./access-query"
import { readLastGroup } from "./last-group"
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
export function AccessGate({
  next = null,
  fallback = <AccessLoading />,
  contentOnError = false,
  children: screens,
}: AccessGateProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { access, hasFailed, reload } = useAccess()
  const isSignedIn = access.status === "signed_in"
  // What is typed or marked on the screens belongs to the account, and goes away with it.
  const children = <Fragment key={isSignedIn ? access.account.email : null}>{screens}</Fragment>
  useAccountChangeCheck()
  const isHidden = useRestoredPageCheck(isSignedIn)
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

  useEffect(() => {
    function check() {
      if (document.visibilityState === "visible") void checkAccountChange(queryClient)
    }
    document.addEventListener("visibilitychange", check)
    return () => document.removeEventListener("visibilitychange", check)
  }, [queryClient])
}

/**
 * The browser can store this document on the way out and restore it as it was, account included, after
 * a sign-out. The account is hidden before the page is stored and stays so until the access is read again.
 */
function useRestoredPageCheck(isSignedIn: boolean): boolean {
  const queryClient = useQueryClient()
  const [isHidden, setIsHidden] = useState(false)

  useEffect(() => {
    const { queryKey } = accessQuery

    function hide(event: PageTransitionEvent) {
      if (event.persisted && isSignedIn) flushSync(() => setIsHidden(true))
    }
    async function check(event: PageTransitionEvent) {
      if (!event.persisted) return
      if (!isSignedIn) return void queryClient.refetchQueries({ queryKey })
      flushSync(() => setIsHidden(true))
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKey[0] })
      await queryClient.resetQueries({ queryKey })
      setIsHidden(false)
    }
    const checkRestored = (event: PageTransitionEvent) => void check(event)

    window.addEventListener("pagehide", hide)
    window.addEventListener("pageshow", checkRestored)
    return () => {
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", checkRestored)
    }
  }, [isSignedIn, queryClient])

  return isHidden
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
