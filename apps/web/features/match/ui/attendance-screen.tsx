"use client"

import { useParams } from "next/navigation"
import type { GroupSummary, Session } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { DetailScreen } from "../../group-shell/detail-screen"
import { LoadError } from "../../group-shell/load-error"
import { useCurrentGroup } from "../../group-shell/use-current-group"
import { useSessionLive } from "../../live/use-session-live"
import { AttendancePanel } from "../../sessions/attendance-panel"
import { CanceledNotice } from "../../sessions/canceled-notice"
import { SessionLoading } from "../../sessions/session-loading"
import { SessionNotFound } from "../../sessions/session-not-found"
import { sessionPath } from "../../sessions/session-paths"
import { sessionQuery } from "../../sessions/session-queries"
import { isOperatorRole } from "../../sessions/session-roles"
import { openMatchOf } from "../../sessions/session-status"
import { WhenAndWhere } from "../../sessions/when-and-where"
import { teamsOf } from "../application/on-field"
import { matchQuery } from "./match-queries"

/** The attendance of a game whose own screen already shows something else. */
export function AttendanceScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()

  if (!group || !signedIn) return null
  return (
    <DetailScreen title="Presença" parentPath={sessionPath(group.slug, sessionId)}>
      <div className="flex flex-1 flex-col gap-6">
        <GameAttendance key={sessionId} group={group} id={sessionId} email={signedIn.account.email} />
      </div>
    </DetailScreen>
  )
}

function GameAttendance({ group, id, email }: { group: GroupSummary; id: string; email: string }) {
  const { data: session, error, refetch } = useQuery(sessionQuery(group.slug, id))
  const playingIds = usePlayingIds(group, session)
  useSessionLive(group.slug, id)

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <SessionNotFound slug={group.slug} />
  return (
    <>
      {session.status === "canceled" ? <CanceledNotice /> : null}
      <WhenAndWhere session={session} />
      <AttendancePanel group={group} session={session} email={email} playingIds={playingIds} />
    </>
  )
}

/** Who is on the field of the match that is not over yet, read only for who can mark the others. */
function usePlayingIds({ slug, role }: GroupSummary, session: Session | null | undefined): ReadonlySet<string> {
  const matchId = session ? openMatchOf(session)?.id : undefined
  const { data: match } = useQuery({
    ...matchQuery({ slug, sessionId: session?.id ?? "", matchId: matchId ?? "" }),
    enabled: isOperatorRole(role) && matchId !== undefined,
  })
  if (!match || match.status === "finished") return new Set()
  return new Set(teamsOf(match).flatMap(({ players }) => players.map(({ id }) => id)))
}
