import { openMatchOf, type MatchSummary } from "./match.js"
import {
  EnteringPlayersChangedError,
  RotationAlreadyAppliedError,
  RotationPendingError,
} from "./rotation-errors.js"
import type { Session } from "./session.js"

export type NextMatchStep =
  "tiebreak" | "queue_team" | "leaving" | "ready" | "limit_reached"

type RotationStatus = "nothing_to_do" | "queue_team_missing" | "ready"

const STEP_OF_ROTATION: Readonly<Record<RotationStatus, NextMatchStep>> = {
  nothing_to_do: "ready",
  queue_team_missing: "queue_team",
  ready: "leaving",
}

/** Between two matches, only the rotation can still be missing. */
export function stepOfRotation(rotation: RotationStatus): NextMatchStep {
  return STEP_OF_ROTATION[rotation]
}

/** When no next match is awaited. `null` in a match, and when the session is not in progress. */
export function stepWithoutNextMatch(
  { status }: Pick<Session, "status">,
  matches: readonly MatchSummary[]
): NextMatchStep | null {
  if (status !== "in_progress") return null
  const open = openMatchOf(matches)
  if (!open) return "limit_reached"
  return open.status === "awaiting_tiebreak" ? "tiebreak" : null
}

/** The queue enters a team before the next match, and never during it. */
export function requireRotationDone(step: NextMatchStep | null): void {
  if (step === "queue_team" || step === "leaving") {
    throw new RotationPendingError()
  }
}

/** What comes after a match is settled once the next one starts. */
export function requireLastMatch(
  matches: readonly MatchSummary[],
  matchId: string
): MatchSummary {
  const last = matches.at(-1)
  if (last?.id !== matchId) throw new RotationAlreadyAppliedError()
  return last
}

/** Nobody enters a team without having been seen by who confirms it. */
export function requireSeenEntering(
  entering: readonly string[],
  seen: readonly string[]
): void {
  const isSame =
    entering.length === seen.length &&
    entering.every((playerId, index) => playerId === seen[index])
  if (!isSame) throw new EnteringPlayersChangedError()
}
