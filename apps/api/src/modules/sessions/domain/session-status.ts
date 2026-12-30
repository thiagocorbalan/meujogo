import {
  InvalidTransitionError,
  SessionAlreadyStartedError,
} from "./session-errors.js"

export type SessionStatus =
  "preparing" | "drawn" | "in_progress" | "closed" | "canceled" | "voided"

const NEXT_STATUSES: Readonly<Record<SessionStatus, readonly SessionStatus[]>> =
  {
    preparing: ["drawn", "canceled"],
    drawn: ["preparing", "in_progress", "canceled"],
    in_progress: ["closed"],
    closed: ["voided"],
    canceled: [],
    voided: [],
  }

/** The first match is what takes a session to them. */
const STARTED_STATUSES: readonly SessionStatus[] = [
  "in_progress",
  "closed",
  "voided",
]

/** The sessions that are still to end. */
export const OPEN_STATUSES = [
  "preparing",
  "drawn",
  "in_progress",
] as const satisfies readonly SessionStatus[]

/** The sessions that count as a game of the group. */
export const GAME_STATUSES = [
  ...OPEN_STATUSES,
  "closed",
] as const satisfies readonly SessionStatus[]

export function countsAsGame(status: SessionStatus): boolean {
  return GAME_STATUSES.some((counted) => counted === status)
}

export function requireTransition(from: SessionStatus, to: SessionStatus) {
  if (!NEXT_STATUSES[from].includes(to)) throw new InvalidTransitionError()
}

export function requireCancelable(status: SessionStatus) {
  if (STARTED_STATUSES.includes(status)) throw new SessionAlreadyStartedError()
  requireTransition(status, "canceled")
}
