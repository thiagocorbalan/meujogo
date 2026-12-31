import type { CorrectEventRequest, LateGoalRequest, Match, MatchEvent } from "@meujogo/shared"
import type { LineupIntent } from "./command-of"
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

/** Who came in or out cannot be corrected, only undone. */
export type CorrectableEvent = Exclude<MatchEvent, { type: LineupIntent["type"] }>

export function draftOf(event: CorrectableEvent): EventDraft {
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

type Corrected = {
  /** As the person saw it. */
  readonly event: CorrectableEvent
  /** With who was on the field then. */
  readonly match: Pick<Match, "teams">
  readonly assistsEnabled: boolean
}

export function correctionOf(draft: EventDraft, corrected: Corrected): EventCorrection {
  const { kind, playerId } = draft
  switch (kind) {
    case "goal":
    case "penalty_goal":
      return { type: "goal", playerId, isPenalty: kind === "penalty_goal", ...changedAssistOf(draft, corrected) }
    case "own_goal":
      return { type: "own_goal", playerId }
    case "saved":
    case "off_target":
      return { type: "missed_penalty", playerId, result: kind }
  }
}

/** An assist that was not touched is left out, so that one that got there meanwhile is not lost. */
function changedAssistOf(draft: EventDraft, { event, match, assistsEnabled }: Corrected) {
  const { kind, playerId, assistPlayerId } = draft
  const isSameTeam = teamOfPlayer(match, playerId)?.id === event.teamId
  const canStay = isSameTeam && (assistsEnabled || playerId === event.playerId)
  const isUntouched = event.type === "goal" && kind === "goal" && assistPlayerId === event.relatedPlayerId
  return isUntouched && canStay ? {} : { assistPlayerId: assistOf(draft, assistsEnabled) }
}

/** With the minute as it was typed, which can be empty. */
export function lateGoalOf(draft: EventDraft, minute: string, assistsEnabled: boolean): LateGoal {
  const { kind, playerId } = draft
  const minuteS = minuteSOf(minute)
  return {
    playerId,
    assistPlayerId: assistOf(draft, assistsEnabled),
    isPenalty: kind === "penalty_goal",
    isOwnGoal: kind === "own_goal",
    ...(minuteS === null ? {} : { minuteS }),
  }
}

/** Of a minute as it was typed. The 1st one goes until second 59. */
export function minuteSOf(minute: string): number | null {
  return minute === "" ? null : (Number(minute) - 1) * 60
}

function assistOf({ kind, assistPlayerId }: EventDraft, assistsEnabled: boolean): string | null {
  return assistsEnabled && kind === "goal" ? assistPlayerId : null
}

export function minuteDigits(typed: string): string {
  return typed.replace(/\D/g, "").replace(/^0+/, "").slice(0, 3)
}
