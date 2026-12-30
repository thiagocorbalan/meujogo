import type { LiveSubject, LiveUpdate } from "@meujogo/shared"
import type { QueryKey } from "@tanstack/react-query"
import { matchQuery } from "../sessions/match-queries"
import { attendanceKey, currentSessionQuery, sessionQuery } from "../sessions/session-queries"

/** The session that a channel is about. */
export interface LivePlace {
  slug: string
  sessionId: string
}

/** What to read again after an update. */
export function changedKeys(place: LivePlace, { changes, matchId }: LiveUpdate): QueryKey[] {
  return changes.flatMap((subject) => keysOf(place, subject, matchId))
}

/** Everything that the updates can change, for when some of them may have been missed. */
export function allKeys(place: LivePlace): QueryKey[] {
  return changedKeys(place, { changes: ["session", "match"] })
}

function keysOf({ slug, sessionId }: LivePlace, subject: LiveSubject, matchId: string | undefined): QueryKey[] {
  const session = sessionQuery(slug, sessionId).queryKey
  const attendance = attendanceKey(slug, sessionId)
  switch (subject) {
    case "session":
      return [session, attendance, currentSessionQuery(slug).queryKey]
    case "attendance":
    case "teams":
      return [session, attendance]
    case "match":
      return [session, matchId === undefined ? everyMatchKey({ slug, sessionId }) : matchKey({ slug, sessionId }, matchId)]
  }
}

const matchKey = (place: LivePlace, matchId: string) => matchQuery({ ...place, matchId }).queryKey

/** What the keys of all the matches of a session start with. */
const everyMatchKey = (place: LivePlace): QueryKey => matchKey(place, "").slice(0, -1)
