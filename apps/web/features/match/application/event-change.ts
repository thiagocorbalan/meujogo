import { isSameEvent } from "@meujogo/engines"
import type { Match } from "@meujogo/shared"
import { isOfLineup } from "./command-of"
import type { CorrectableEvent, EventCorrection, LateGoal } from "./event-draft"
import { hasRecorded, type RequestId } from "./request-ids"

/** What only the admin does to the events, also after the end of the match. */
export type EventChange =
  /** With the event as the person saw it. */
  | { readonly type: "correct"; readonly event: CorrectableEvent; readonly correction: EventCorrection }
  | { readonly type: "delete"; readonly event: CorrectableEvent }
  | { readonly type: "late"; readonly goal: LateGoal }

export type AskedChange = { readonly change: EventChange; readonly asked: RequestId }

/** What a change is about: two of the same subject cannot both be written. */
export function subjectOf(change: EventChange): string {
  return change.type === "late" ? "late" : change.event.id
}

type Current = Pick<Match, "events" | "voidedEventIds">

/** Whether a change that got no answer is in the match after all. */
export function hasLanded(match: Current, { change, asked }: AskedChange): boolean {
  if (change.type === "delete") return match.voidedEventIds.includes(change.event.id)
  return hasRecorded(match, asked.id)
}

/** Whether nobody changed what can be corrected since the event was seen. */
export function isStillThere({ events }: Pick<Match, "events">, seen: CorrectableEvent): boolean {
  const current = events.find(({ id }) => id === seen.id)
  if (!current || isOfLineup(current)) return false
  return isSameEvent(current, seen.type === "goal" ? { ...seen, assistPlayerId: seen.relatedPlayerId } : seen)
}

/** The server takes a change of an event that somebody else changed, so it is compared right before. */
export function readsFirst({ change, asked }: AskedChange): boolean {
  return change.type !== "late" || asked.earlierIds.length > 0
}

export type Standing =
  | "to_send"
  | "landed"
  /** Not this one, but what was asked in its place before. */
  | "earlier_landed"
  | "changed_elsewhere"

export function standingOf(match: Current, asking: AskedChange): Standing {
  const { change, asked } = asking
  if (asked.isRepeated && hasLanded(match, asking)) return "landed"
  if (asked.earlierIds.some((id) => hasRecorded(match, id))) return "earlier_landed"
  if (change.type !== "late" && !isStillThere(match, change.event)) return "changed_elsewhere"
  return "to_send"
}
