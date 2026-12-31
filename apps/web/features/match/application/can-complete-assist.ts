import type { MatchEvent, Session } from "@meujogo/shared"
import type { DeviceMoment } from "../../../lib/server-clock"
import type { ReceivedMatch } from "./match-gateway"
import { assistantsOf, matchAt } from "./on-field"

export type AssistOffer = {
  match: ReceivedMatch
  moment: DeviceMoment
  assistsEnabled: boolean | undefined
  sessionStatus: Session["status"] | undefined
  reader: { readonly isAdmin: boolean; readonly isOperator: boolean }
}

/** Who recorded the goal can complete it while the match is played, and the admin until the session ends. */
export function canCompleteAssist(event: MatchEvent, { match, moment, assistsEnabled, sessionStatus, reader }: AssistOffer): boolean {
  const isWithoutAssist = event.type === "goal" && !event.isPenalty && event.relatedPlayerId === null
  if (!assistsEnabled || !isWithoutAssist || assistantsOf(matchAt(match, event.minuteS, moment), event).length === 0) return false
  if (reader.isAdmin) return sessionStatus === "in_progress"
  return reader.isOperator && event.recordedByMe && match.status === "in_progress"
}
