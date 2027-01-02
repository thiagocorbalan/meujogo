"use client"

import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GroupSummary } from "@meujogo/shared"
import { ImmersiveBlock } from "@meujogo/ui/components/mj/header"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import type { LiveStatus } from "../../connection/live-status"
import { useConnection } from "../../connection/use-connection"
import { DetailScreen } from "../../group-shell/detail-screen"
import { LoadError } from "../../group-shell/load-error"
import { useCurrentGroup } from "../../group-shell/use-current-group"
import { SessionNotFound } from "../../sessions/session-not-found"
import { sessionPath } from "../../sessions/session-paths"
import { isOperatorRole } from "../../sessions/session-roles"
import type { InSession, ReceivedMatch } from "../application/match-gateway"
import { LiveMatch, MatchFrame } from "./live-match"
import type { MatchPlace } from "./match-queries"
import { MatchHeader } from "./match-top"
import { NextMatchLine } from "./next-match-line"
import { TiebreakDialog } from "./tiebreak-dialog"
import { useMatchEnd } from "./use-match-end"
import { useMatchPassage } from "./use-match-passage"
import { useOpenMatch, type OpenMatchView, type OpenNight } from "./use-open-match"
import { useSessionEnd } from "./use-session-end"

export function MatchScreen() {
  const { sessionId, matchId } = useParams<{ sessionId: string; matchId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { id: accountId } = signedIn.account
  const place = { slug: group.slug, sessionId, matchId }
  return <OpenMatch key={`${accountId} ${matchId}`} place={place} group={group} accountId={accountId} />
}

type OpenMatchProps = { place: MatchPlace; group: GroupSummary; accountId: string }

export function OpenMatch({ place, group, accountId }: OpenMatchProps) {
  const { slug, sessionId } = place
  const { view, night, live, hasFailed, reload } = useOpenMatch(place, accountId, isOperatorRole(group.role))
  const gamePath = sessionPath(slug, sessionId)

  if (view) return <SessionMatch place={place} group={group} accountId={accountId} view={view} night={night} live={live} />
  if (view === undefined && !hasFailed) {
    return <MatchLoading header={<MatchHeader groupName={group.name} parentPath={gamePath} session={night.data} />} />
  }
  return (
    <DetailScreen title="Partida" parentPath={gamePath}>
      {view === null ? <SessionNotFound slug={slug} /> : <LoadError onRetry={reload} />}
    </DetailScreen>
  )
}

type SessionMatchProps = OpenMatchProps & { view: OpenMatchView<InSession>; night: OpenNight; live: LiveStatus }

/** With what the end of a match does in its session. */
function SessionMatch({ place, group, accountId, view, night, live }: SessionMatchProps) {
  const { confirmed, isRead, isFromApi } = view
  const isOperator = isOperatorRole(group.role)
  const connection = useConnection({ sessionId: place.sessionId, live, canMark: isOperator && view.match.status === "in_progress" })
  const gamePath = sessionPath(place.slug, place.sessionId)
  const session = night.data
  const awaitsNext =
    view.match.status === "finished" && session?.status === "in_progress" && session.matches.at(-1)?.id === place.matchId
  const [isHeld, setIsHeld] = useState(false)
  const tiebreakRef = useRef<HTMLDivElement>(null)
  const { noteEnding } = useMatchEnd({ place, match: confirmed, isRead, isOperator, isHeld: isHeld || session?.status === "closed" })
  useMatchPassage({ place, match: confirmed, isFromApi, session, isOperator, isHeld })
  useSessionEnd({ place, status: session?.status, isHeld })

  return (
    <LiveMatch
      group={group}
      view={view}
      parentPath={gamePath}
      source={{ place, accountId, night, connection }}
      onHold={setIsHeld}
      onFinish={noteEnding}
      outcomeRef={tiebreakRef}
      next={!isOperator && awaitsNext ? <NextMatchLine key={endingOf(confirmed)} place={place} /> : null}
      outcome={
        <Link href={gamePath} replace prefetch={false} className={buttonVariants()}>
          Abrir o jogo
        </Link>
      }
    >
      {isOperator ? (
        <TiebreakDialog
          place={place}
          accountId={accountId}
          match={confirmed}
          isOpen={view.match.status === "awaiting_tiebreak" && !isHeld}
          blockedReason={connection.closingBlock}
          popupRef={tiebreakRef}
        />
      ) : null}
    </LiveMatch>
  )
}

/** Another one each time that the match ends, or that a correction changes how it did. */
function endingOf({ endedAt, advancingTeamId, score }: ReceivedMatch): string {
  return [endedAt, advancingTeamId, score.a, score.b].join()
}

function MatchLoading({ header }: { header: ReactNode }) {
  return (
    <MatchFrame
      top={
        <ImmersiveBlock>
          {header}
          <div aria-hidden="true" className="mt-10 mb-4 flex items-center justify-between">
            <Skeleton className="size-[72px] rounded-full bg-on-hero-12" />
            <Skeleton className="h-16 w-28 bg-on-hero-12" />
            <Skeleton className="size-[72px] rounded-full bg-on-hero-12" />
          </div>
        </ImmersiveBlock>
      }
    >
      <div role="status" aria-label="Carregando o jogo" className="grid grid-cols-2 gap-3">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </MatchFrame>
  )
}
