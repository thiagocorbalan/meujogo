"use client"

import { useEffect, useRef } from "react"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useAccess } from "../access/access-query"
import { LoadingScreen } from "../access/loading-spinner"
import { LoadError } from "../group-shell/load-error"
import { AccountNameForm } from "./account-name-form"
import { ClosedInviteInApp } from "./closed-invite-in-app"
import { InviteFrame } from "./invite-frame"
import { accountQuery, closedReasonOf, inviteOptionsQuery, openOptionsOf, settledOf, useIsReadHere, useJoin } from "./invite-queries"
import { PlayerChoice } from "./player-choice"
import { SettledInvite } from "./settled-invite"

/** The start of the invite: it finds out where the person is and asks only what is missing. */
export function InviteScreen({ token }: { token: string }) {
  const { access } = useAccess()

  return access.status === "signed_in" ? <Invite token={token} accountId={access.account.id} /> : null
}

function Invite({ token, accountId }: { token: string; accountId: string }) {
  const router = useRouter()
  const options = useQuery(inviteOptionsQuery(token))
  const account = useQuery(accountQuery)
  const join = useJoin(token, accountId)
  const isRead = useIsReadHere(inviteOptionsQuery(token).queryKey, options)
  const settled = join.data ?? (isRead ? settledOf(options.data) : null)
  const closed = closedReasonOf(options.error) ?? closedReasonOf(join.error)
  const isNameless = account.data?.name === null
  useTitleFocusAfter(isNameless)
  // What is behind can be the sign-in, which would send the person here again.
  const leave = () => router.replace("/")

  if (settled) return <SettledInvite token={token} settled={settled} />
  if (closed) return <ClosedInviteInApp reason={closed} token={token} />

  const isUnreadable = options.isError && !isRead
  const openOptions = options.data && !isUnreadable ? openOptionsOf(options.data) : null
  if (options.data && !openOptions && !isUnreadable) return <LoadingScreen />

  const failed = [...(isUnreadable ? [options] : []), ...(account.isError && !account.data ? [account] : [])]
  if (!openOptions || !account.data) {
    return (
      <InviteFrame title={openOptions?.group.name ?? "Convite"} onBack={leave}>
        {failed.length > 0 ? (
          <LoadError onRetry={() => failed.forEach(({ refetch }) => void refetch())} />
        ) : (
          <ChoiceLoading />
        )}
      </InviteFrame>
    )
  }

  const { group } = openOptions
  if (isNameless) return <AccountNameForm accountId={accountId} groupName={group.name} onBack={leave} />
  return (
    <InviteFrame title={group.name} subtitle="Convite" onBack={leave}>
      <PlayerChoice token={token} options={openOptions} join={join} />
    </InviteFrame>
  )
}

/** The field that had the focus goes away with the question. */
function useTitleFocusAfter(isAsking: boolean) {
  const wasAsking = useRef(false)

  useEffect(() => {
    if (wasAsking.current && !isAsking) document.querySelector("h1")?.focus()
    wasAsking.current = isAsking
  }, [isAsking])
}

function ChoiceLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col rounded-xl bg-surface">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex h-16 items-center gap-3 px-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  )
}
