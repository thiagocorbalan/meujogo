import {
  isGoalkeeper,
  type AttendancePlayer,
  type AttendanceSession,
} from "./attendance.js"
import { InvalidTransitionError, NoOpenSpotError } from "./session-errors.js"
import { takesIntoTeams, type SessionStatus } from "./session-status.js"

export interface TeamSize {
  readonly id: string
  readonly size: number
}

export interface SpotRule {
  readonly fieldPlayersPerTeam: number
  readonly teamIdsOnField: readonly string[]
}

type Candidate = Pick<AttendancePlayer, "answer" | "registration" | "position">
type GoalkeeperRule = Pick<AttendanceSession, "goalkeeperMode">

export interface Promotion extends SpotRule, GoalkeeperRule {
  readonly sessionStatus: SessionStatus
  readonly player: Candidate
  readonly team: TeamSize
}

export function teamsWithOpenSpot<Team extends TeamSize>(
  teams: readonly Team[],
  rule: SpotRule
): Team[] {
  return teams.filter(
    (team) => hasOpenSpot(team, rule) && !rule.teamIdsOnField.includes(team.id)
  )
}

/** The spots are of outfield players. */
export function canTakeSpot(player: Candidate, rule: GoalkeeperRule): boolean {
  return (
    player.answer === "queued" &&
    player.registration === "active" &&
    !isGoalkeeper(player, rule)
  )
}

export function requirePromotion(promotion: Promotion): void {
  const { sessionStatus, player, team, teamIdsOnField } = promotion
  const isAllowed =
    takesIntoTeams(sessionStatus) &&
    canTakeSpot(player, promotion) &&
    !teamIdsOnField.includes(team.id)
  if (!isAllowed) {
    throw new InvalidTransitionError()
  }
  if (!hasOpenSpot(team, promotion)) throw new NoOpenSpotError()
}

function hasOpenSpot(
  { size }: TeamSize,
  { fieldPlayersPerTeam }: SpotRule
): boolean {
  return size < fieldPlayersPerTeam
}
