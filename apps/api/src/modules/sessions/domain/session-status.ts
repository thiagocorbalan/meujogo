import {
  GoalkeepersLockedError,
  InvalidTransitionError,
  SessionAlreadyStartedError,
  TeamsLockedError,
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

export const NOT_STARTED_STATUSES = [
  "preparing",
  "drawn",
] as const satisfies readonly SessionStatus[]

export const OPEN_STATUSES = [
  ...NOT_STARTED_STATUSES,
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

export function hasNotStarted(status: SessionStatus): boolean {
  return NOT_STARTED_STATUSES.some((notStarted) => notStarted === status)
}

/** Before the draw there are no teams, and after the end nobody joins them. */
export function takesIntoTeams(status: SessionStatus): boolean {
  return status === "drawn" || status === "in_progress"
}

export function requireNotStarted(status: SessionStatus) {
  if (STARTED_STATUSES.includes(status)) throw new SessionAlreadyStartedError()
  if (!hasNotStarted(status)) throw new InvalidTransitionError()
}

/** While no match has started, the teams can be drawn, changed and undone. */
export function requireTeamsUnlocked(status: SessionStatus) {
  if (STARTED_STATUSES.includes(status)) throw new TeamsLockedError()
  if (!hasNotStarted(status)) throw new InvalidTransitionError()
}

/** The setup is of the drawn teams, and the first match locks it. */
export function requireSetupOpen(status: SessionStatus) {
  if (STARTED_STATUSES.includes(status)) throw new GoalkeepersLockedError()
  if (status !== "drawn") throw new InvalidTransitionError()
}

export function requireCancelable(status: SessionStatus) {
  if (STARTED_STATUSES.includes(status)) throw new SessionAlreadyStartedError()
  requireTransition(status, "canceled")
}
