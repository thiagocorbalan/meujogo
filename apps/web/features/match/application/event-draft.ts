import type { CorrectEventRequest, LateGoalRequest, Match, MatchEvent } from "@meujogo/shared"
import { assistantsOf, teamOfPlayer } from "./on-field"

type WithoutId<Request> = Request extends unknown ? Omit<Request, "clientEventId"> : never
export type EventCorrection = WithoutId<CorrectEventRequest>
export type LateGoal = WithoutId<LateGoalRequest>

export type EventKind = "goal" | "penalty_goal" | "own_goal" | "saved" | "off_target"

/** An event as the admin wants it to be. */
export type EventDraft = {
  readonly kind: EventKind
  readonly playerId: string
  /** Kept while the kind has none, for when the person goes back to one that has. */
  readonly assistPlayerId: string | null
}

export function draftOf(event: MatchEvent): EventDraft {
  const { playerId } = event
  switch (event.type) {
    case "goal":
      return { kind: event.isPenalty ? "penalty_goal" : "goal", playerId, assistPlayerId: event.relatedPlayerId }
    case "own_goal":
      return { kind: "own_goal", playerId, assistPlayerId: null }
    case "missed_penalty":
      return { kind: event.result, playerId, assistPlayerId: null }
  }
}

export function withAuthor(match: Pick<Match, "teams">, draft: EventDraft, playerId: string): EventDraft {
  const canAssist = draftAssistants(match, { playerId }).some(({ id }) => id === draft.assistPlayerId)
  return { ...draft, playerId, assistPlayerId: canAssist ? draft.assistPlayerId : null }
}

/** Who can have given the pass to that author. */
export function draftAssistants(match: Pick<Match, "teams">, { playerId }: Pick<EventDraft, "playerId">) {
  const team = teamOfPlayer(match, playerId)
  return team ? assistantsOf(match, { teamId: team.id, playerId }) : []
}

export function correctionOf(draft: EventDraft, assistsEnabled: boolean): EventCorrection {
  const { kind, playerId } = draft
  switch (kind) {
    case "goal":
    case "penalty_goal":
      return { type: "goal", playerId, isPenalty: kind === "penalty_goal", assistPlayerId: assistOf(draft, assistsEnabled) }
    case "own_goal":
      return { type: "own_goal", playerId }
    case "saved":
    case "off_target":
      return { type: "missed_penalty", playerId, result: kind }
  }
}

/** With the minute as it was typed, which can be empty. */
export function lateGoalOf(draft: EventDraft, minute: string, assistsEnabled: boolean): LateGoal {
  const { kind, playerId } = draft
  return {
    playerId,
    assistPlayerId: assistOf(draft, assistsEnabled),
    isPenalty: kind === "penalty_goal",
    isOwnGoal: kind === "own_goal",
    // The 1st minute goes until second 59.
    ...(minute === "" ? {} : { minuteS: (Number(minute) - 1) * 60 }),
  }
}

function assistOf({ kind, assistPlayerId }: EventDraft, assistsEnabled: boolean): string | null {
  return assistsEnabled && kind === "goal" ? assistPlayerId : null
}

export function minuteDigits(typed: string): string {
  return typed.replace(/\D/g, "").replace(/^0+/, "").slice(0, 3)
}

/** Whether nobody changed what can be corrected since the event was seen. */
export function isSameEvent(seen: MatchEvent, current: MatchEvent | undefined): boolean {
  if (!current || current.id !== seen.id) return false
  const [one, other] = [seen, current].map((event) => JSON.stringify([correctionOf(draftOf(event), true), event.relatedPlayerId]))
  return one === other
}
