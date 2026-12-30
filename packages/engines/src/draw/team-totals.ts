import { PACE_LEVELS, SKILL_LEVELS } from "./levels.ts"
import type { DrawPlayer, DrawWeights } from "./types.ts"

export interface TeamTotals {
  elo: number
  skill: number
  pace: number
  goals: number
  defense: number
  midfield: number
  attack: number
}

export function emptyTotals(): TeamTotals {
  return {
    elo: 0,
    skill: 0,
    pace: 0,
    goals: 0,
    defense: 0,
    midfield: 0,
    attack: 0,
  }
}

/** What one player adds to a team. */
export function shareOf(player: DrawPlayer): TeamTotals {
  const share = emptyTotals()
  share.elo = player.elo
  share.skill = SKILL_LEVELS[player.skill]
  share.pace = PACE_LEVELS[player.pace]
  share.goals = player.goalsPerMatch
  share[player.fieldPosition] = 1
  return share
}

export function addShare(totals: TeamTotals, share: TeamTotals): void {
  totals.elo += share.elo
  totals.skill += share.skill
  totals.pace += share.pace
  totals.goals += share.goals
  totals.defense += share.defense
  totals.midfield += share.midfield
  totals.attack += share.attack
}

export function replaceShare(
  totals: TeamTotals,
  leaving: TeamTotals,
  arriving: TeamTotals
): void {
  totals.elo += arriving.elo - leaving.elo
  totals.skill += arriving.skill - leaving.skill
  totals.pace += arriving.pace - leaving.pace
  totals.goals += arriving.goals - leaving.goals
  totals.defense += arriving.defense - leaving.defense
  totals.midfield += arriving.midfield - leaving.midfield
  totals.attack += arriving.attack - leaving.attack
}

export function totalsOf(players: readonly DrawPlayer[]): TeamTotals {
  const totals = emptyTotals()
  for (const player of players) addShare(totals, shareOf(player))
  return totals
}

/**
 * Skill, pace and goals compare the average of each player, brought back to the
 * scale of a sum by the average team size: between teams of the same size, that
 * is exactly the sum.
 *
 * The search calls this for every swap it tries: a helper that receives the
 * field name would read better, but dynamic access is too slow for that.
 */
export function costOfTotals(
  teams: readonly TeamTotals[],
  averageTeamSize: number,
  weights: DrawWeights
): number {
  let highestElo = Number.NEGATIVE_INFINITY
  let lowestElo = Number.POSITIVE_INFINITY
  let highestSkill = Number.NEGATIVE_INFINITY
  let lowestSkill = Number.POSITIVE_INFINITY
  let highestPace = Number.NEGATIVE_INFINITY
  let lowestPace = Number.POSITIVE_INFINITY
  let highestGoals = Number.NEGATIVE_INFINITY
  let lowestGoals = Number.POSITIVE_INFINITY
  let defense = 0
  let midfield = 0
  let attack = 0
  for (const team of teams) {
    const toAverageSize = averageTeamSize / sizeOf(team)
    const elo = team.elo * toAverageSize
    const skill = team.skill * toAverageSize
    const pace = team.pace * toAverageSize
    const goals = team.goals * toAverageSize
    if (elo > highestElo) highestElo = elo
    if (elo < lowestElo) lowestElo = elo
    if (skill > highestSkill) highestSkill = skill
    if (skill < lowestSkill) lowestSkill = skill
    if (pace > highestPace) highestPace = pace
    if (pace < lowestPace) lowestPace = pace
    if (goals > highestGoals) highestGoals = goals
    if (goals < lowestGoals) lowestGoals = goals
    defense += team.defense
    midfield += team.midfield
    attack += team.attack
  }

  const playerCount = defense + midfield + attack
  let positionGap = 0
  for (const team of teams) {
    const size = sizeOf(team)
    // Multiplying first keeps the ideal free of a second rounding.
    positionGap +=
      Math.abs(team.defense - (defense * size) / playerCount) +
      Math.abs(team.midfield - (midfield * size) / playerCount) +
      Math.abs(team.attack - (attack * size) / playerCount)
  }

  return (
    (weights.elo * (highestElo - lowestElo)) / averageTeamSize / 100 +
    weights.skill * (highestSkill - lowestSkill) +
    weights.pace * (highestPace - lowestPace) +
    weights.goals * (highestGoals - lowestGoals) +
    weights.position * positionGap
  )
}

/** Every player has exactly one position. */
function sizeOf({ defense, midfield, attack }: TeamTotals): number {
  return defense + midfield + attack
}
