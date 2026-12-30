import type { AttendancePlayer } from "./attendance.js"
import { InvalidTransitionError, NoOpenSpotError } from "./session-errors.js"
import type { SessionStatus } from "./session-status.js"

export interface TeamSize {
  readonly id: string
  readonly size: number
}

export interface SpotRule {
  readonly fieldPlayersPerTeam: number
  readonly teamIdsOnField: readonly string[]
}

export interface Promotion extends SpotRule {
  readonly sessionStatus: SessionStatus
  readonly player: Pick<AttendancePlayer, "answer" | "registration">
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

export function requirePromotion(promotion: Promotion): void {
  const { sessionStatus, player, team, teamIdsOnField } = promotion
  const hasTeams = sessionStatus === "drawn" || sessionStatus === "in_progress"
  const isWaiting =
    player.answer === "queued" && player.registration === "active"
  if (!hasTeams || !isWaiting || teamIdsOnField.includes(team.id)) {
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
