"use client"

import { useRef, type RefObject } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GroupSummary, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { courtName } from "../courts/court-names"
import { isWebLink } from "../courts/web-link"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { CancelSession } from "./cancel-session"
import { dayLabel, hourLabel } from "./game-clock"
import { SessionDetails } from "./session-details"
import { SessionLoading } from "./session-loading"
import { newSessionPath } from "./session-paths"
import { sessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { isUpcoming } from "./session-status"

export function SessionScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <Game key={sessionId} group={group} id={sessionId} email={signedIn.account.email} />
  ) : null
}

type GameProps = { group: GroupSummary; id: string; email: string }

function Game({ group: { slug, role }, id, email }: GameProps) {
  const canceledRef = useRef<HTMLDivElement>(null)
  const { data: session, error, refetch } = useQuery(sessionQuery(slug, id))

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <NotFound slug={slug} />
  return (
    <div className="flex flex-col gap-6">
      {session.status === "canceled" ? <CanceledNotice ref={canceledRef} /> : null}
      <WhenAndWhere session={session} />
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

function WhenAndWhere({ session: { startsAt, venue } }: { session: Session }) {
  return (
    <Hero>
      <HeroNumber value={hourLabel(startsAt)} label={dayLabel(startsAt)} />
      <div className="flex flex-col items-start wrap-anywhere">
        <p className="text-base font-bold">{courtName(venue)}</p>
        {venue.address ? <p className="text-sm text-white/80">{venue.address}</p> : null}
        {venue.mapsUrl && isWebLink(venue.mapsUrl) ? (
          <a
            href={venue.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 -mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            <Icon path={iconPath("location-outline")} className="size-5" />
            Como chegar
          </a>
        ) : null}
      </div>
    </Hero>
  )
}

function CanceledNotice({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  return (
    <Alert
      ref={ref}
      role="status"
      tabIndex={-1}
      className="outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <Icon path={iconPath("info")} />
      <AlertTitle>Este jogo foi cancelado.</AlertTitle>
      <AlertDescription>Ele saiu da agenda.</AlertDescription>
    </Alert>
  )
}

function NotFound({ slug }: { slug: string }) {
  return (
    <EmptyScreen
      title="Não encontramos esse jogo."
      action={
        <Link href={tabPath(slug, "game")} replace className={buttonVariants()}>
          Ir para a aba Jogo
        </Link>
      }
    />
  )
}
