import type { Match, MatchEvent } from "@meujogo/shared"
import type { EventCorrection, LateGoal } from "./event-draft"
import { hasRecorded, type RequestId } from "./request-ids"

/** What only the admin does to the events, also after the end of the match. */
export type EventChange =
  /** With the event as the person saw it. */
  | { readonly type: "correct"; readonly event: MatchEvent; readonly correction: EventCorrection }
  | { readonly type: "delete"; readonly event: MatchEvent }
  | { readonly type: "late"; readonly goal: LateGoal }

export type AskedChange = { readonly change: EventChange; readonly asked: RequestId }

/** What a change is about: two of the same subject cannot both be written. */
export function subjectOf(change: EventChange): string {
  return change.type === "late" ? "late" : change.event.id
}

/** Whether a change that got no answer is in the match after all. */
export function hasLanded(match: Pick<Match, "events" | "voidedEventIds">, { change, asked }: AskedChange): boolean {
  if (change.type === "delete") return match.voidedEventIds.includes(change.event.id)
  return hasRecorded(match, asked.id)
}
