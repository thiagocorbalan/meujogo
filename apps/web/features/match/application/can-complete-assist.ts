import type { Match, MatchEvent, Session } from "@meujogo/shared"
import { assistantsOf } from "./on-field"

export type AssistOffer = {
  match: Match
  assistsEnabled: boolean | undefined
  sessionStatus: Session["status"] | undefined
  reader: { readonly isAdmin: boolean; readonly isOperator: boolean }
}

/** Who recorded the goal can complete it while the match is played, and the admin until the session ends. */
export function canCompleteAssist(event: MatchEvent, { match, assistsEnabled, sessionStatus, reader }: AssistOffer): boolean {
  const isWithoutAssist = event.type === "goal" && !event.isPenalty && event.relatedPlayerId === null
  if (!assistsEnabled || !isWithoutAssist || assistantsOf(match, event).length === 0) return false
  if (reader.isAdmin) return sessionStatus === "in_progress"
  return reader.isOperator && event.recordedByMe && match.status === "in_progress"
}
