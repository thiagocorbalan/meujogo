"use client"

import { useEffect, useRef, type ComponentProps, type RefObject } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GameSessionStatus, GroupSummary } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { SettledArea } from "../../lib/settled-area"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useSessionLive } from "../live/use-session-live"
import { AttendancePanel } from "./attendance-panel"
import { CancelSession } from "./cancel-session"
import { CanceledNotice } from "./canceled-notice"
import { DrawnGame } from "./drawn-game"
import { DrawnActions } from "./drawn-actions"
import { GameHero } from "./game-hero"
import { lostChoiceText } from "./next-match-texts"
import { NightPanel } from "./night-panel"
import { SessionDetails } from "./session-details"
import { SessionLoading } from "./session-loading"
import { newSessionPath } from "./session-paths"
import { SessionNotFound } from "./session-not-found"
import { sessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { isOpen, isUpcoming } from "./session-status"
import { SimulationLink } from "./simulation-link"
import { WhenAndWhere } from "./when-and-where"

export function SessionScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <Game key={sessionId} group={group} id={sessionId} email={signedIn.account.email} />
  ) : null
}

type SessionTopProps = ComponentProps<typeof NightPanel>

function SessionTop(props: SessionTopProps) {
  const { session } = props
  if (isUpcoming(session.status)) return <WhenAndWhere session={session} />
  if (session.status === "in_progress") return <NightPanel {...props} />
  return <GameHero session={session} />
}

type GameProps = { group: GroupSummary; id: string; email: string }

function Game({ group, id, email }: GameProps) {
  const { slug, role } = group
  const canceledRef = useRef<HTMLDivElement>(null)
  const { data: session, error, refetch } = useQuery(sessionQuery(slug, id))
  const isUnsavedRef = useRef(false)
  useSessionLive(slug, id)
  useLostChoice(session?.status, isUnsavedRef)

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <SessionNotFound slug={slug} />
  return (
    <SettledArea className="flex flex-col gap-6">
      {session.status === "canceled" ? <CanceledNotice ref={canceledRef} /> : null}
      <SessionTop slug={slug} role={role} session={session} email={email} isUnsavedRef={isUnsavedRef} />
      {session.status === "preparing" ? <AttendancePanel group={group} session={session} email={email} /> : null}
      {session.status === "drawn" ? <DrawnGame group={group} session={session} email={email} /> : null}
      <DrawnActions group={group} session={session} email={email} />
      <SessionDetails session={session} />
      {isUpcoming(session.status) && isOperatorRole(role) ? (
        <Link href={newSessionPath(slug)} className={buttonVariants({ variant: "secondary" })}>
          Marcar outro jogo
        </Link>
      ) : null}
      {isOpen(session.status) ? <SimulationLink group={group} /> : null}
      {isAdminRole(role) ? <CancelSession slug={slug} session={session} email={email} noticeRef={canceledRef} /> : null}
    </SettledArea>
  )
}

/** What was being chosen goes away with the part of the screen that is only for a game in progress. */
function useLostChoice(status: GameSessionStatus | undefined, isUnsavedRef: RefObject<boolean>): void {
  useEffect(() => {
    if (!status || status === "in_progress") return
    if (isUnsavedRef.current) toast.info(lostChoiceText(status))
    isUnsavedRef.current = false
  }, [status, isUnsavedRef])
}
