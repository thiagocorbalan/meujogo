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
 * The search calls this for every swap it tries: a helper that receives the
 * field name would read better, but dynamic access is too slow for that.
 */
export function costOfTotals(
  teams: readonly TeamTotals[],
  playersPerTeam: number,
  weights: DrawWeights
): number {
  const first = teams[0]
  let highestElo = first.elo
  let lowestElo = first.elo
  let highestSkill = first.skill
  let lowestSkill = first.skill
  let highestPace = first.pace
  let lowestPace = first.pace
  let highestGoals = first.goals
  let lowestGoals = first.goals
  let defense = 0
  let midfield = 0
  let attack = 0
  for (const team of teams) {
    if (team.elo > highestElo) highestElo = team.elo
    else if (team.elo < lowestElo) lowestElo = team.elo
    if (team.skill > highestSkill) highestSkill = team.skill
    else if (team.skill < lowestSkill) lowestSkill = team.skill
    if (team.pace > highestPace) highestPace = team.pace
    else if (team.pace < lowestPace) lowestPace = team.pace
    if (team.goals > highestGoals) highestGoals = team.goals
    else if (team.goals < lowestGoals) lowestGoals = team.goals
    defense += team.defense
    midfield += team.midfield
    attack += team.attack
  }

  const idealDefense = defense / teams.length
  const idealMidfield = midfield / teams.length
  const idealAttack = attack / teams.length
  let positionGap = 0
  for (const team of teams) {
    positionGap +=
      Math.abs(team.defense - idealDefense) +
      Math.abs(team.midfield - idealMidfield) +
      Math.abs(team.attack - idealAttack)
  }

  return (
    (weights.elo * (highestElo - lowestElo)) / playersPerTeam / 100 +
    weights.skill * (highestSkill - lowestSkill) +
    weights.pace * (highestPace - lowestPace) +
    weights.goals * (highestGoals - lowestGoals) +
    weights.position * positionGap
  )
}
