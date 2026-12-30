import { isSameDay } from "./game-day.js"
import {
  SessionAlreadyExistsError,
  SessionInProgressError,
  SessionSameDayError,
} from "./session-errors.js"
import { countsAsGame } from "./session-status.js"
import type { Session } from "./session.js"

export type ScheduledSession = Pick<Session, "startsAt" | "status">

export interface RequestedStart {
  readonly startsAt: Date
  readonly confirmSameDay: boolean
}

export interface GroupAgenda {
  readonly isAnyInProgress: boolean
  /** At least the sessions of the requested day. */
  readonly nearby: readonly ScheduledSession[]
}

export function requireStartAllowed(
  { startsAt, confirmSameDay }: RequestedStart,
  { isAnyInProgress, nearby }: GroupAgenda
): void {
  if (isAnyInProgress) throw new SessionInProgressError()
  if (nearby.some((session) => takesTheTime(session, startsAt))) {
    throw new SessionAlreadyExistsError()
  }
  const firstOfTheDay = findFirstOfTheDay(nearby, startsAt)
  if (firstOfTheDay && !confirmSameDay) {
    throw new SessionSameDayError(firstOfTheDay.startsAt)
  }
}

function takesTheTime(session: ScheduledSession, startsAt: Date): boolean {
  return (
    session.status !== "canceled" &&
    session.startsAt.getTime() === startsAt.getTime()
  )
}

function findFirstOfTheDay(
  sessions: readonly ScheduledSession[],
  day: Date
): ScheduledSession | undefined {
  return sessions
    .filter(
      ({ status, startsAt }) => countsAsGame(status) && isSameDay(startsAt, day)
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0]
}
