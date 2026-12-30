"use client"

import { useParams } from "next/navigation"
import type { GroupSummary } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useSessionLive } from "../live/use-session-live"
import { AttendancePanel } from "./attendance-panel"
import { CanceledNotice } from "./canceled-notice"
import { SessionLoading } from "./session-loading"
import { SessionNotFound } from "./session-not-found"
import { sessionPath } from "./session-paths"
import { sessionQuery } from "./session-queries"
import { WhenAndWhere } from "./when-and-where"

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
  useSessionLive(group.slug, id)

  if (session === undefined) return error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />
  if (session === null) return <SessionNotFound slug={group.slug} />
  return (
    <>
      {session.status === "canceled" ? <CanceledNotice /> : null}
      <WhenAndWhere session={session} />
      <AttendancePanel group={group} session={session} email={email} />
    </>
  )
}
