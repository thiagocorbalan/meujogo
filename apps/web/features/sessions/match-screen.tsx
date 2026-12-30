"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import type { GroupRole, Match } from "@meujogo/shared"
import { Hero, HeroPill } from "@meujogo/ui/components/mj/hero"
import { ListRow } from "@meujogo/ui/components/mj/list"
import { LiveBadge } from "@meujogo/ui/components/mj/live-badge"
import { MatchTimer } from "@meujogo/ui/components/mj/match-timer"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { SaveFailure } from "../courts/save-failure"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { displayName } from "../players/player-names"
import { openPauseOf, remainingNow } from "./match-clock"
import { matchQuery, useFinishMatch, useMatchClock } from "./match-queries"
import { clockLabel, useTimeReading, type Received } from "./server-clock"
import { SessionLoading } from "./session-loading"
import { SessionNotFound } from "./session-not-found"
import { sessionPath } from "./session-paths"
import { SessionQuestion } from "./session-question"
import { isOperatorRole } from "./session-roles"
import { TeamSection } from "./team-section"

export function MatchScreen() {
  const { sessionId, matchId } = useParams<{ sessionId: string; matchId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { email } = signedIn.account
  return (
    <OpenMatch
      key={`${email} ${matchId}`}
      slug={group.slug}
      role={group.role}
      sessionId={sessionId}
      matchId={matchId}
      email={email}
    />
  )
}

type OpenMatchProps = { slug: string; role: GroupRole; sessionId: string; matchId: string; email: string }

function OpenMatch(props: OpenMatchProps) {
  const { slug, role, sessionId } = props
  const { data: match, error, refetch } = useQuery(matchQuery(props))
  const gamePath = sessionPath(slug, sessionId)

  return (
    <DetailScreen title={match ? `Partida ${String(match.number)}` : "Partida"} parentPath={gamePath}>
      {match ? (
        <div className="flex flex-col gap-6">
          {match.status === "finished" ? (
            <FinishedMatch gamePath={gamePath} />
          ) : isOperatorRole(role) && match.status === "in_progress" ? (
            <OperatedClock {...props} match={match} />
          ) : (
            <ClockHero match={match} />
          )}
          <Lineup team={match.teams.a} />
          <Lineup team={match.teams.b} />
          {isOperatorRole(role) ? <FinishMatch {...props} match={match} /> : null}
        </div>
      ) : match === null ? (
        <SessionNotFound slug={slug} />
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : (
        <SessionLoading />
      )}
    </DetailScreen>
  )
}

type MatchProps = OpenMatchProps & { match: Received<Match> }

function OperatedClock({ match, email, ...place }: MatchProps) {
  const { error, toggle } = useMatchClock(place, email)
  return (
    <div className="flex flex-col gap-3">
      <ClockHero match={match} onToggle={() => toggle(match)} />
      {error ? <SaveFailure error={error} /> : null}
    </div>
  )
}

function ClockHero({ match, onToggle }: { match: Received<Match>; onToggle?: () => void }) {
  const remaining = useTimeReading(() => remainingNow(match))
  const isPaused = openPauseOf(match) !== undefined
  return (
    <Hero>
      <div className="flex flex-col items-center gap-4">
        {match.status === "in_progress" ? <LiveBadge pulse={!isPaused} /> : null}
        <MatchTimer
          remaining={remaining}
          duration={match.durationMin * 60}
          paused={isPaused}
          label={remaining === 0 ? "Acabou o tempo" : undefined}
          onToggle={onToggle}
        />
      </div>
    </Hero>
  )
}

function FinishedMatch({ gamePath }: { gamePath: string }) {
  return (
    <div className="flex flex-col gap-3">
      <Hero>
        <HeroPill className="self-center">Encerrada</HeroPill>
      </Hero>
      <Link href={gamePath} replace className={buttonVariants()}>
        Abrir o jogo
      </Link>
    </div>
  )
}

function Lineup({ team }: { team: Match["teams"]["a"] }) {
  const isGoalkeeper = ({ role }: (typeof team.players)[number]) => role === "goalkeeper"
  const goalkeeperFirst = team.players.toSorted((one, other) => Number(isGoalkeeper(other)) - Number(isGoalkeeper(one)))
  return (
    <TeamSection team={team}>
      {goalkeeperFirst.map((player) => (
        <ListRow
          key={player.id}
          height="tall"
          self={player.isMe}
          start={<PlayerAvatar initials={initialsOf(displayName(player))} photo={player.avatarUrl ?? undefined} />}
          title={displayName(player)}
          meta={isGoalkeeper(player) ? "goleiro" : undefined}
        />
      ))}
    </TeamSection>
  )
}

/** Stays on the screen after the end, because the question closes only then. */
function FinishMatch({ slug, role, sessionId, matchId, email, match }: MatchProps) {
  const router = useRouter()
  const finishing = useFinishMatch({ slug, sessionId, matchId }, email)
  const remaining = useTimeReading(() => remainingNow(match))
  const hasFinished = finishing.data?.status === "finished"
  const isEarly = remaining > 0

  useEffect(() => {
    if (hasFinished) router.replace(sessionPath(slug, sessionId))
  }, [hasFinished, router, slug, sessionId])

  return (
    <SessionQuestion
      slug={slug}
      label="Encerrar partida"
      title={`Encerrar a partida ${String(match.number)}?`}
      description={isEarly ? `Ainda faltam ${clockLabel(remaining)}.` : undefined}
      confirmLabel="Encerrar partida"
      dismissLabel="Continuar jogando"
      variant="destructive"
      change={finishing}
      isAvailable={match.status === "in_progress"}
      blockedReason={isEarly && !isAdminRole(role) ? "Só o admin pode encerrar antes" : undefined}
      goneCode="match_not_running"
    />
  )
}
