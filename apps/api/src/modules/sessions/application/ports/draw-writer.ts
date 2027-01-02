import type { MatchPlan } from "../../domain/match-plan.js"
import type { SessionRef } from "../session-ref.js"

export const DRAW_WRITER = Symbol("DrawWriter")

export interface NewTeam {
  readonly name: string
  readonly colorName: string
  readonly colorHex: string
  readonly playerIds: readonly string[]
}

export interface NewDraw {
  /** In the order of the session. */
  readonly teams: readonly NewTeam[]
  /** In order, with everyone who is not in a team. */
  readonly queue: readonly string[]
}

/**
 * Every write needs the lock of the session, and erases the setup of the previous teams:
 * `plan` takes the place of the one that was chosen in it.
 */
export interface DrawWriter {
  /** Takes the place of the previous draw, and the session becomes `drawn`. */
  saveDraw(
    ref: SessionRef,
    draw: NewDraw,
    plan: MatchPlan,
    author: { readonly changedBy: string; readonly at: Date }
  ): Promise<void>
  /** Confirms whoever is in the queue, and the session goes back to `preparing`. */
  discardDraw(
    ref: SessionRef,
    plan: MatchPlan,
    changedBy: string
  ): Promise<void>
}
