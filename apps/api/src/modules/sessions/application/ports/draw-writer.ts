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

/** Every write needs the lock of the session. */
export interface DrawWriter {
  /** Takes the place of the previous draw, and the session becomes `drawn`. */
  saveDraw(
    ref: SessionRef,
    draw: NewDraw,
    author: { readonly changedBy: string; readonly at: Date }
  ): Promise<void>
  /** Confirms whoever is in the queue, and the session goes back to `preparing`. */
  discardDraw(ref: SessionRef, changedBy: string): Promise<void>
}
