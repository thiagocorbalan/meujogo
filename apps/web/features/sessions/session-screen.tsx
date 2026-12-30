"use client"

import { useRef } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GroupSummary, Session } from "@meujogo/shared"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { courtName } from "../courts/court-names"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { AttendancePanel } from "./attendance-panel"
import { CancelSession } from "./cancel-session"
import { CanceledNotice } from "./canceled-notice"
import { DrawnGame } from "./drawn-game"
import { DrawnActions } from "./drawn-actions"
import { dayLabel, hourLabel } from "./game-clock"
import { SessionDetails } from "./session-details"
import { SessionLoading } from "./session-loading"
import { newSessionPath } from "./session-paths"
import { SessionNotFound } from "./session-not-found"
import { sessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { isUpcoming } from "./session-status"
import { WayThere, WhenAndWhere } from "./when-and-where"

export function SessionScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <Game key={sessionId} group={group} id={sessionId} email={signedIn.account.email} />
  ) : null
}

type GameProps = { group: GroupSummary; id: string; email: string }

function Game({ group, id, email }: GameProps) {
  const { slug, role } = group
  const canceledRef = useRef<HTMLDivElement>(null)
  const { data: session, error, refetch } = useQuery(sessionQuery(slug, id))

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <SessionNotFound slug={slug} />
  return (
    <div className="flex flex-col gap-6">
      {session.status === "canceled" ? <CanceledNotice ref={canceledRef} /> : null}
      {isUpcoming(session.status) ? <WhenAndWhere session={session} /> : <GameHero session={session} />}
      {session.status === "preparing" ? <AttendancePanel group={group} session={session} email={email} /> : null}
      {session.status === "drawn" ? <DrawnGame group={group} session={session} email={email} /> : null}
      <DrawnActions group={group} session={session} email={email} />
      <SessionDetails session={session} />
      {isUpcoming(session.status) && isOperatorRole(role) ? (
        <Link href={newSessionPath(slug)} className={buttonVariants({ variant: "secondary" })}>
          Marcar outro jogo
        </Link>
      ) : null}
      {isAdminRole(role) ? <CancelSession slug={slug} session={session} email={email} noticeRef={canceledRef} /> : null}
    </div>
  )
}

function GameHero({ session: { startsAt, venue } }: { session: Session }) {
  return (
    <Hero>
      <HeroNumber value={hourLabel(startsAt)} label={dayLabel(startsAt)} />
      <div className="flex flex-col items-start wrap-anywhere">
        <p className="text-base font-bold">{courtName(venue)}</p>
        {venue.address ? <p className="text-sm text-white/80">{venue.address}</p> : null}
        <WayThere venue={venue} className="mt-1 -mb-2" />
      </div>
    </Hero>
  )
}
