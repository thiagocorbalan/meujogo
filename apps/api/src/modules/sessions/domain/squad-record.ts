import type { LiveSubject } from "../../../kernel/live-updates.js"
import type { Answer } from "./attendance.js"

/** Where somebody is in a session, on the field or not. */
export interface SquadPlace {
  readonly answer: Answer
  readonly queuePosition: number | null
  readonly teamId: string | null
}

export interface PlaceChange {
  readonly sessionId: string
  readonly playerId: string
  readonly before: SquadPlace
  readonly after: SquadPlace
  /** How many the team of `before` had once the change was made. */
  readonly previousTeamSize: number | null
}

/** What an event of the match changed outside the field, to be given back when it is undone. */
export interface SquadRecord {
  readonly places: readonly PlaceChange[]
  /** Of the injury that the event opened. */
  readonly injuredAt: Date | null
}

export function hasMoved(
  before: SquadPlace,
  after: Pick<SquadPlace, "answer" | "teamId">
): boolean {
  return before.answer !== after.answer || before.teamId !== after.teamId
}

/** What the change of `places` shows in the screens of the session. */
export function subjectsOf(places: readonly PlaceChange[]): LiveSubject[] {
  if (places.length === 0) return []
  return places.some(({ before, after }) => before.teamId !== after.teamId)
    ? ["attendance", "teams"]
    : ["attendance"]
}
