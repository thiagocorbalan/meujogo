import { ForbiddenError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import {
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  MatchNotRunningError,
  OnlyAdminBeforeTimeError,
  SameTeamError,
  TooManyEventsError,
  TooManyPausesError,
  TooManyReopeningsError,
} from "./match-errors.js"
import { InvalidTransitionError } from "./session-errors.js"
import { takesIntoTeams, type SessionStatus } from "./session-status.js"
import type { Session } from "./session.js"

const TEAMS_FOR_TIEBREAK = 3
/** With the voided ones. */
const MAX_EVENTS = 300

export type MatchStatus = "in_progress" | "awaiting_tiebreak" | "finished"

/** Team A plays on side `a`. */
export interface MatchTeams {
  readonly teamAId: string
  readonly teamBId: string
}

export interface MatchSummary extends MatchTeams {
  readonly id: string
  /** From 1, in the order of the session. */
  readonly number: number
  readonly status: MatchStatus
  /** Who was chosen to stay after a draw. */
  readonly advancingTeamId: string | null
  /** After a draw, the team that receives the queue. */
  readonly queueTeamId: string | null
  readonly startedAt: Date
  readonly endedAt: Date | null
}

export interface MatchPause {
  readonly clientEventId: string
  readonly pausedAt: Date
  readonly resumedAt: Date | null
  /** When the request to resume reached the server. */
  readonly resumeReceivedAt: Date | null
}

export interface MatchEnder {
  readonly userId: string
  readonly accountName: string
}

export interface Match extends MatchSummary {
  /** `null` also when that account was deleted. */
  readonly endedBy: MatchEnder | null
  readonly pauses: readonly MatchPause[]
}

/** `a` is team A. */
export interface Score {
  readonly a: number
  readonly b: number
}

export function requireStartable(
  { status, plannedMatches }: Pick<Session, "status" | "plannedMatches">,
  matches: readonly MatchSummary[],
  { teamAId, teamBId }: MatchTeams
): void {
  if (!takesIntoTeams(status)) throw new InvalidTransitionError()
  if (openMatchOf(matches)) throw new MatchInProgressError()
  if (matches.length >= plannedMatches) throw new MatchLimitReachedError()
  if (teamAId === teamBId) throw new SameTeamError()
}

export function requireBetweenMatches(
  { status }: Pick<Session, "status">,
  matches: readonly MatchSummary[]
): void {
  if (status !== "in_progress") throw new InvalidTransitionError()
  if (openMatchOf(matches)) throw new MatchInProgressError()
}

/** A team may play short, but not without anybody. */
export function requirePlayersInTeams(
  teams: readonly { readonly name: string; readonly size: number }[]
): void {
  const empty = teams.find(({ size }) => size === 0)
  if (empty) throw new EmptyTeamError(empty.name)
}

export function requirePausesWithinLimit(count: number, limit: number): void {
  if (count > limit) throw new TooManyPausesError()
}

/** Each one adds a pause, and every device reads all of them. */
export function requireReopeningWithinLimit(
  pauseCount: number,
  limit: number
): void {
  if (pauseCount >= limit) throw new TooManyReopeningsError()
}

export function requireEventsWithinLimit(count: number): void {
  if (count > MAX_EVENTS) throw new TooManyEventsError()
}

/** `recordedBy` is `null` when that account was deleted. */
export function requireAssistAuthor(
  { userId, role }: { readonly userId: string; readonly role: GroupRole },
  recordedBy: string | null
): void {
  if (recordedBy !== userId && !hasMinimumRole(role, "admin")) {
    throw new ForbiddenError()
  }
}

export function requireOpenToAssist(
  role: GroupRole,
  sessionStatus: SessionStatus,
  matchEndedAt: number | null
): void {
  if (sessionStatus !== "in_progress") throw new InvalidTransitionError()
  if (matchEndedAt !== null && !hasMinimumRole(role, "admin")) {
    throw new MatchNotRunningError()
  }
}

export function requireTimeToFinish(role: GroupRole, remainingS: number): void {
  if (remainingS > 0 && !hasMinimumRole(role, "admin")) {
    throw new OnlyAdminBeforeTimeError()
  }
}

export function statusAfterEnd(
  matchNumber: number,
  teamCount: number,
  { a, b }: Score
): "awaiting_tiebreak" | "finished" {
  const needsTiebreak =
    matchNumber === 1 && teamCount >= TEAMS_FOR_TIEBREAK && a === b
  return needsTiebreak ? "awaiting_tiebreak" : "finished"
}

/** `null` in a draw. */
export function winnerOf(
  { teamAId, teamBId }: MatchTeams,
  { a, b }: Score
): string | null {
  if (a === b) return null
  return a > b ? teamAId : teamBId
}

export function openMatchOf(
  matches: readonly MatchSummary[]
): MatchSummary | undefined {
  return matches.find(({ status }) => status !== "finished")
}

/**
 * Whether the tiebreak may still go back to the match. Not when a correction asked for it:
 * everyone had left the field, and what came after that end stays.
 */
export function canReopen(
  { status }: Pick<MatchSummary, "status">,
  stays: readonly { readonly leftAtS: number | null }[]
): boolean {
  return (
    status === "awaiting_tiebreak" &&
    stays.some(({ leftAtS }) => leftAtS === null)
  )
}

export function teamIdsOnField(matches: readonly MatchSummary[]): string[] {
  const open = openMatchOf(matches)
  return open ? [open.teamAId, open.teamBId] : []
}

export function lastFinishedAtOf(
  matches: readonly MatchSummary[]
): Date | null {
  return matches.reduce<Date | null>(
    (last, { status, endedAt }) =>
      status === "finished" && endedAt && (!last || endedAt > last)
        ? endedAt
        : last,
    null
  )
}
