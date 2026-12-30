"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import type { GroupRole, GroupSummary, Match, MatchEvent } from "@meujogo/shared"
import { ImmersiveBlock, ImmersiveSheet } from "@meujogo/ui/components/mj/header"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { SaveFailure } from "../../courts/save-failure"
import { DetailScreen } from "../../group-shell/detail-screen"
import { LoadError } from "../../group-shell/load-error"
import { isAdminRole } from "../../group-shell/roles"
import { useCurrentGroup } from "../../group-shell/use-current-group"
import { SessionNotFound } from "../../sessions/session-not-found"
import { sessionPath } from "../../sessions/session-paths"
import type { TimedSession } from "../../sessions/session-queries"
import { isOperatorRole } from "../../sessions/session-roles"
import { openPauseOf } from "../application/match-time"
import { FinishMatch } from "./finish-match"
import type { MatchPlace } from "./match-queries"
import { MatchTabs, useMatchTab } from "./match-tabs"
import { MatchHeader, MatchMenu, MatchTop } from "./match-top"
import { ScoreTab } from "./score-tab"
import { TableTab } from "./table-tab"
import { TimelineTab } from "./timeline-tab"
import { useOpenMatch, type OpenMatchView, type OpenNight } from "./use-open-match"
import { useScoring } from "./use-scoring"

export function MatchScreen() {
  const { sessionId, matchId } = useParams<{ sessionId: string; matchId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { email } = signedIn.account
  const place = { slug: group.slug, sessionId, matchId }
  return <OpenMatch key={`${email} ${matchId}`} place={place} group={group} email={email} />
}

type OpenMatchProps = { place: MatchPlace; group: GroupSummary; email: string }

function OpenMatch({ place, group, email }: OpenMatchProps) {
  const { slug, sessionId } = place
  const { view, night, error, reload } = useOpenMatch(place, email)
  const gamePath = sessionPath(slug, sessionId)

  if (view) return <LiveMatch place={place} group={group} view={view} night={night} />
  if (view === undefined && !error) {
    return <MatchLoading header={<MatchHeader groupName={group.name} sessionPath={gamePath} session={night.data} />} />
  }
  return (
    <DetailScreen title="Partida" parentPath={gamePath}>
      {view === null ? <SessionNotFound slug={slug} /> : <LoadError onRetry={reload} />}
    </DetailScreen>
  )
}

type LiveMatchProps = Omit<OpenMatchProps, "email"> & { view: OpenMatchView; night: OpenNight }

function LiveMatch({ place, group: { name, role }, view, night }: LiveMatchProps) {
  const session = night.data
  const { match, assistsEnabled, failure, submit } = view
  const scoring = useScoring({ match, assistsEnabled, submit })
  const gamePath = sessionPath(place.slug, place.sessionId)
  const isOperator = isOperatorRole(role)
  const isOperated = isOperator && match.status === "in_progress"
  const { tab, open } = useMatchTab(isOperated ? ["score", "timeline", "table"] : ["timeline", "table"])
  const toggleClock = () => submit({ type: openPauseOf(match) ? "resume" : "pause" })

  const header = (
    <MatchHeader
      groupName={name}
      sessionPath={gamePath}
      number={match.number}
      session={session}
      action={isOperator ? <MatchMenu sessionPath={gamePath} /> : undefined}
    />
  )
  const timeline = (
    <TimelineTab
      match={match}
      canComplete={(goal) => assistsEnabled && canCompleteAssist(goal, { role, match, session })}
      onComplete={({ id, playerId }, assistPlayerId) =>
        scoring.completeAssist({ goalEventId: id, scorerId: playerId }, assistPlayerId)
      }
    />
  )
  const table = <TableTab match={match} night={night} />

  return (
    <MatchFrame top={<MatchTop match={match} header={header} onToggleClock={isOperated ? toggleClock : undefined} />}>
      {failure ? <CommandFailure error={failure} /> : null}
      <MatchTabs
        tab={tab}
        onOpen={open}
        panels={{
          ...(isOperated ? { score: <ScoreTab match={match} scoring={scoring} /> } : {}),
          timeline,
          table,
        }}
      />
      {match.status === "finished" ? (
        <Link href={gamePath} replace className={buttonVariants()}>
          Abrir o jogo
        </Link>
      ) : null}
      {isOperator ? (
        // Its question outlives the tab, which goes away with the end of the match.
        <div hidden={tab !== "score"}>
          <FinishMatch place={place} role={role} match={match} submit={submit} />
        </div>
      ) : null}
    </MatchFrame>
  )
}

type AssistOffer = { role: GroupRole; match: Match; session?: TimedSession | null }

/** Who recorded the goal can complete it while the match is played, and the admin until the session ends. */
function canCompleteAssist({ recordedByMe }: MatchEvent, { role, match, session }: AssistOffer): boolean {
  if (isAdminRole(role)) return session?.status === "in_progress"
  return isOperatorRole(role) && recordedByMe && match.status === "in_progress"
}

/** Follows the page, because the row that was tapped can be far from the top. */
function CommandFailure({ error }: { error: Error }) {
  return (
    <div className="sticky top-2 z-20 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
      <SaveFailure error={error} />
    </div>
  )
}

function MatchFrame({ top, children }: { top: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col bg-surface">
      {top}
      <ImmersiveSheet className="flex-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</ImmersiveSheet>
    </main>
  )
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
