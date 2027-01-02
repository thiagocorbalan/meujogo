"use client"

import { useEffect, useRef, useState, type ComponentProps, type RefObject } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GameSessionStatus, GroupSummary, Session, SessionResult } from "@meujogo/shared"
import { ConnectionStatus } from "@meujogo/ui/components/mj/connection-status"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cn } from "@meujogo/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { BehindModals } from "../../lib/behind-modals"
import { SettledArea } from "../../lib/settled-area"
import { useConnection } from "../connection/use-connection"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useSessionLive } from "../live/use-session-live"
import { useAttributesCleanup } from "../players/player-queries"
import { AttendancePanel } from "./attendance-panel"
import { CancelSession } from "./cancel-session"
import { CanceledNotice } from "./canceled-notice"
import { CloseSession } from "./close-session"
import { useTitleFocusWhenOver } from "./closed-game"
import { championsText } from "./closing-texts"
import { DayRankingView } from "./day-ranking-view"
import { DrawnGame } from "./drawn-game"
import { DrawnActions } from "./drawn-actions"
import { GameHero } from "./game-hero"
import { lostChoiceText, sessionOverText } from "./next-match-texts"
import { NightPanel } from "./night-panel"
import { SessionDetails } from "./session-details"
import { SessionLoading } from "./session-loading"
import { newSessionPath } from "./session-paths"
import { SessionNotFound } from "./session-not-found"
import { sessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { isUpcoming, resultOf } from "./session-status"
import { SimulationLink } from "./simulation-link"
import { championsOf } from "./standings-rows"
import { UnratedReminder } from "./unrated-reminder"
import { WhenAndWhere } from "./when-and-where"

export function SessionScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <Game key={sessionId} group={group} id={sessionId} accountId={signedIn.account.id} />
  ) : null
}

type SessionTopProps = ComponentProps<typeof NightPanel> & {
  championRef: RefObject<HTMLElement | null>
  hasClosedNow: boolean
}

function SessionTop({ championRef, hasClosedNow, ...props }: SessionTopProps) {
  const { slug, role, session, accountId } = props
  const result = resultOf(session)
  if (result) {
    return (
      <DayRankingView
        slug={slug}
        role={role}
        accountId={accountId}
        session={session}
        result={result}
        championRef={championRef}
        isNew={hasClosedNow}
      />
    )
  }
  if (isUpcoming(session.status)) return <WhenAndWhere session={session} />
  if (session.status === "in_progress") return <NightPanel {...props} />
  return <GameHero session={session} />
}

type GameProps = { group: GroupSummary; id: string; accountId: string }

function Game({ group, id, accountId }: GameProps) {
  const { slug, role } = group
  const canceledRef = useRef<HTMLDivElement>(null)
  const championRef = useRef<HTMLElement>(null)
  const { data: session, error, refetch } = useQuery(sessionQuery(slug, id))
  const isUnsavedRef = useRef(false)
  const live = useSessionLive(slug, id)
  const isPlaying = session?.status === "in_progress"
  const { band, bandSize, closingBlock } = useConnection({ sessionId: id, live, isShown: isPlaying })
  useAttributesCleanup(group, isAdminRole(role))
  useLostChoice(session?.status, isUnsavedRef)
  const hasClosedNow = useHasClosedNow(session?.status)
  useTitleFocusWhenOver(hasClosedNow)

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <SessionNotFound slug={slug} />
  const result = resultOf(session)
  return (
    <BehindModals>
      <SettledArea content={isPlaying ? bandSize : undefined} className={cn("flex flex-col", result ? "flex-1" : "gap-6")}>
        {isPlaying ? <ConnectionStatus {...band} /> : null}
        {/* Before the text comes, because a live region that arrives with it is not read out. */}
        {session.status === "in_progress" || session.status === "closed" ? (
          <p role="status" aria-label="Andamento da sessão" className="sr-only">
            {hasClosedNow && result ? closedNews(session, result) : null}
          </p>
        ) : null}
        {session.status === "canceled" ? <CanceledNotice ref={canceledRef} /> : null}
        <SessionTop slug={slug} role={role} session={session} accountId={accountId} isUnsavedRef={isUnsavedRef} championRef={championRef} hasClosedNow={hasClosedNow} />
        {isOperatorRole(role) ? (
          <CloseSession key={`close ${accountId}`} slug={slug} session={session} role={role} accountId={accountId} closingBlock={closingBlock} outcomeRef={championRef} />
        ) : null}
        {session.status === "preparing" ? <AttendancePanel group={group} session={session} accountId={accountId} /> : null}
        {session.status === "drawn" ? <DrawnGame group={group} session={session} accountId={accountId} /> : null}
        <DrawnActions group={group} session={session} accountId={accountId} />
        {result ? null : <SessionDetails session={session} />}
        {isUpcoming(session.status) && isOperatorRole(role) ? (
          <Link href={newSessionPath(slug)} className={buttonVariants({ variant: "secondary" })}>
            Marcar outro jogo
          </Link>
        ) : null}
        {isUpcoming(session.status) ? <SimulationLink group={group} /> : null}
        {isAdminRole(role) ? <CancelSession slug={slug} session={session} accountId={accountId} noticeRef={canceledRef} /> : null}
        {session.status === "closed" ? (
          <UnratedReminder key={`remind ${accountId}`} slug={slug} sessionId={id} role={role} outcomeRef={championRef} />
        ) : null}
      </SettledArea>
    </BehindModals>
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

function closedNews({ teams }: Session, result: SessionResult): string {
  return `${sessionOverText("closed")} ${championsText(championsOf(teams, result))}.`
}

/** Whether the session was closed with the screen open. */
function useHasClosedNow(status: GameSessionStatus | undefined): boolean {
  const [seen, setSeen] = useState({ status, hasClosed: false })
  if (seen.status !== status) setSeen({ status, hasClosed: seen.status !== undefined && status === "closed" })
  return seen.hasClosed
}
