import type { LeftoverMove } from "@meujogo/engines"
import type { SessionRef } from "../session-ref.js"
import type { TeamLabel } from "../team-labels.js"
import type { MatchRef } from "./match-store.js"

export const ROTATION_READER = Symbol("RotationReader")

export interface RotationReader {
  /** Empty while the rotation of the match was not applied. */
  listMoves(ref: MatchRef): Promise<LeftoverMove[]>
}

export interface QueueFormedTeam extends TeamLabel {
  readonly position: number
  readonly matchesBeforeCreation: number
}

export const ROTATION_WRITER = Symbol("RotationWriter")

/** Every write needs the lock of the session. */
export interface RotationWriter {
  /** `null` takes the choice back. */
  saveQueueTeam(ref: MatchRef, teamId: string | null): Promise<void>
  saveMoves(ref: MatchRef, moves: readonly LeftoverMove[]): Promise<void>
  /** Answers its id. */
  createTeam(ref: SessionRef, team: QueueFormedTeam): Promise<string>
}
