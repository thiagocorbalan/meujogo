import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import {
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  OnlyAdminBeforeTimeError,
  SameTeamError,
  TooManyPausesError,
} from "./match-errors.js"
import { InvalidTransitionError } from "./session-errors.js"
import { takesIntoTeams } from "./session-status.js"
import type { Session } from "./session.js"

const TEAMS_FOR_TIEBREAK = 3
export const MAX_PAUSES = 100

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

export interface Match extends MatchSummary {
  readonly pauses: readonly MatchPause[]
}

export interface Score {
  readonly teamA: number
  readonly teamB: number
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

/** A team may play short, but not without anybody. */
export function requirePlayersInTeams(
  teams: readonly { readonly name: string; readonly size: number }[]
): void {
  const empty = teams.find(({ size }) => size === 0)
  if (empty) throw new EmptyTeamError(empty.name)
}

export function requirePausesWithinLimit(count: number): void {
  if (count > MAX_PAUSES) throw new TooManyPausesError()
}

export function requireTimeToFinish(role: GroupRole, remainingS: number): void {
  if (remainingS > 0 && !hasMinimumRole(role, "admin")) {
    throw new OnlyAdminBeforeTimeError()
  }
}

export function statusAfterEnd(
  matchNumber: number,
  teamCount: number,
  { teamA, teamB }: Score
): "awaiting_tiebreak" | "finished" {
  const needsTiebreak =
    matchNumber === 1 && teamCount >= TEAMS_FOR_TIEBREAK && teamA === teamB
  return needsTiebreak ? "awaiting_tiebreak" : "finished"
}

export function openMatchOf(
  matches: readonly MatchSummary[]
): MatchSummary | undefined {
  return matches.find(({ status }) => status !== "finished")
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
