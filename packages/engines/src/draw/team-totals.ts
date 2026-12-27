import { FIELD_POSITIONS, PACE_LEVELS, SKILL_LEVELS } from "./levels.ts"
import type { DrawFieldPosition, DrawPlayer, DrawWeights } from "./types.ts"

export interface TeamTotals {
  elo: number
  skill: number
  pace: number
  goals: number
  positions: Record<DrawFieldPosition, number>
}

export function emptyTotals(): TeamTotals {
  return {
    elo: 0,
    skill: 0,
    pace: 0,
    goals: 0,
    positions: { defense: 0, midfield: 0, attack: 0 },
  }
}

export function addPlayer(totals: TeamTotals, player: DrawPlayer): void {
  totals.elo += player.elo
  totals.skill += SKILL_LEVELS[player.skill]
  totals.pace += PACE_LEVELS[player.pace]
  totals.goals += player.goalsPerMatch
  totals.positions[player.fieldPosition] += 1
}

export function removePlayer(totals: TeamTotals, player: DrawPlayer): void {
  totals.elo -= player.elo
  totals.skill -= SKILL_LEVELS[player.skill]
  totals.pace -= PACE_LEVELS[player.pace]
  totals.goals -= player.goalsPerMatch
  totals.positions[player.fieldPosition] -= 1
}

export function totalsOf(players: readonly DrawPlayer[]): TeamTotals {
  const totals = emptyTotals()
  for (const player of players) addPlayer(totals, player)
  return totals
}

export function costOfTotals(
  teams: readonly TeamTotals[],
  playersPerTeam: number,
  weights: DrawWeights
): number {
  return (
    (weights.elo * amplitude(teams, "elo")) / playersPerTeam / 100 +
    weights.skill * amplitude(teams, "skill") +
    weights.pace * amplitude(teams, "pace") +
    weights.goals * amplitude(teams, "goals") +
    weights.position * positionGap(teams)
  )
}

function amplitude(
  teams: readonly TeamTotals[],
  part: "elo" | "skill" | "pace" | "goals"
): number {
  let highest = Number.NEGATIVE_INFINITY
  let lowest = Number.POSITIVE_INFINITY
  for (const team of teams) {
    const value = team[part]
    if (value > highest) highest = value
    if (value < lowest) lowest = value
  }
  return highest - lowest
}

function positionGap(teams: readonly TeamTotals[]): number {
  let gap = 0
  for (const position of FIELD_POSITIONS) {
    let total = 0
    for (const team of teams) total += team.positions[position]
    const ideal = total / teams.length
    for (const team of teams) gap += Math.abs(team.positions[position] - ideal)
  }
  return gap
}
