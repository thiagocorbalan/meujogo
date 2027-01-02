import type { LiveSubject, LiveUpdate } from "@meujogo/shared"
import type { QueryKey } from "@tanstack/react-query"
import { attendanceKey, closingPreviewKey, matchesKey, matchKey, nextMatchKey, sessionKeys, sessionQuery } from "../sessions/session-queries"

/** The session that a channel is about. */
export interface LivePlace {
  slug: string
  sessionId: string
}

/** What to read again after an update. */
export function changedKeys(place: LivePlace, { changes, matchId }: LiveUpdate): QueryKey[] {
  return changes.flatMap((subject) => keysOf(place, subject, matchId))
}

/** Whether a match may have ended otherwise. Who defends a goal in the next one is told with the teams, and is not that. */
export function canChangeResult({ changes }: LiveUpdate): boolean {
  return changes.includes("match") && !changes.includes("teams")
}

/** Everything that the updates can change, for when some of them may have been missed. */
export function allKeys(place: LivePlace): QueryKey[] {
  return changedKeys(place, { changes: ["session", "match"] })
}

function keysOf({ slug, sessionId }: LivePlace, subject: LiveSubject, matchId: string | undefined): QueryKey[] {
  const session = sessionQuery(slug, sessionId).queryKey
  const nextMatch = nextMatchKey(slug, sessionId)
  const closingPreview = closingPreviewKey(slug, sessionId)
  switch (subject) {
    case "session":
      return sessionKeys(slug, sessionId)
    case "attendance":
    case "teams":
      return [session, attendanceKey(slug, sessionId), nextMatch, closingPreview]
    case "match":
      return [
        session,
        matchId === undefined ? matchesKey(slug, sessionId) : matchKey(slug, sessionId, matchId),
        nextMatch,
        closingPreview,
      ]
  }
}
