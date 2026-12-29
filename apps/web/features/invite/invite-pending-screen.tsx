"use client"

import { useEffect } from "react"
import type { InvitedGroup } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { StatusChip } from "@meujogo/ui/components/mj/list"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@meujogo/ui/components/ui/empty"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { errorText } from "../../lib/api-client"
import { LoadingScreen } from "../access/loading-spinner"
import { SignOutHeaderButton } from "../access/sign-out-button"
import { SaveButton } from "../forms/save-button"
import { crestColors } from "../group-shell/crest-colors"
import { LoadError } from "../group-shell/load-error"
import { ClosedInviteInApp } from "./closed-invite-in-app"
import { InviteFrame } from "./invite-frame"
import { invitePath } from "./invite-paths"
import { closedReasonOf, invitedGroupQuery, requestStatusQuery, useIsReadHere } from "./invite-queries"
import { GroupEntry } from "./settled-invite"

type InvitePendingScreenProps = {
  token: string
  /** Missing in an address typed by hand; the invite finds it out again. */
  groupId: string | null
}

export function InvitePendingScreen({ token, groupId }: InvitePendingScreenProps) {
  return groupId ? <JoinRequest key={groupId} token={token} groupId={groupId} /> : <InviteStart token={token} />
}

function JoinRequest({ token, groupId }: { token: string; groupId: string }) {
  const status = useQuery(requestStatusQuery(groupId))
  const { data: request, isError, isFetching, refetch } = status
  const isRead = useIsReadHere(requestStatusQuery(groupId).queryKey, status)

  async function check() {
    const { data, error } = await refetch()
    if (error) toast.error(errorText(error))
    else if (data?.status === "pending") toast.info("Ainda falta o organizador aprovar.")
  }

  if (!request || !isRead) {
    if (!isError) return <LoadingScreen />
    return (
      <InviteFrame title="Convite" action={<SignOutHeaderButton />}>
        <LoadError onRetry={() => void refetch()} />
      </InviteFrame>
    )
  }
  switch (request.status) {
    case "approved":
      return <GroupEntry slug={request.slug} />
    case "gone":
      return <ClosedInviteInApp reason="group_unavailable" token={token} />
    case "pending":
      return <Waiting group={request.group} isChecking={isFetching} onCheck={() => void check()} />
    case "declined":
      return <Declined group={request.group} token={token} />
  }
}

function Waiting({ group, isChecking, onCheck }: { group: InvitedGroup; isChecking: boolean; onCheck: () => void }) {
  return (
    <RequestFrame group={group}>
      <EmptyHeader>
        <Crest group={group} />
        <StatusChip>Pendente</StatusChip>
        <EmptyTitle>
          <h2>Falta o organizador aprovar</h2>
        </EmptyTitle>
        <EmptyDescription>
          Seu pedido para entrar no {group.name} foi enviado. Assim que aprovarem, você entra e recebe um e-mail.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <SaveButton variant="secondary" isSaving={isChecking} onClick={onCheck}>
          {isChecking ? null : <Icon path={iconPath("refresh")} />}
          Ver se já aprovaram
        </SaveButton>
      </EmptyContent>
    </RequestFrame>
  )
}

function Declined({ group, token }: { group: InvitedGroup; token: string }) {
  // The link can have expired, or been replaced, since the request.
  const link = useQuery({ ...invitedGroupQuery(token), staleTime: 0 })
  const canAskAgain = !link.isPending && closedReasonOf(link.error) === null

  return (
    <RequestFrame group={group}>
      <EmptyHeader>
        <Crest group={group} />
        <EmptyTitle>
          <h2>O organizador não aprovou sua entrada.</h2>
        </EmptyTitle>
        <EmptyDescription>Fala com quem organiza no grupo do WhatsApp.</EmptyDescription>
      </EmptyHeader>
      {canAskAgain ? (
        <EmptyContent>
          <Link href={invitePath(token)} className={buttonVariants({ variant: "secondary" })}>
            Pedir de novo
          </Link>
        </EmptyContent>
      ) : null}
    </RequestFrame>
  )
}

function RequestFrame({ group, children }: { group: InvitedGroup; children: React.ReactNode }) {
  return (
    <InviteFrame title={group.name} subtitle="Convite" action={<SignOutHeaderButton />}>
      <Empty className="bg-transparent wrap-anywhere">{children}</Empty>
    </InviteFrame>
  )
}

function Crest({ group }: { group: InvitedGroup }) {
  return (
    <EmptyMedia>
      <GroupCrest name={group.name} emblem={group.emblemUrl} {...crestColors(group.accentColor)} size={56} />
    </EmptyMedia>
  )
}

function InviteStart({ token }: { token: string }) {
  const router = useRouter()

  useEffect(() => router.replace(invitePath(token)), [router, token])

  return <LoadingScreen />
}
