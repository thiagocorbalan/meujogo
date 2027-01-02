import type { PlayerStats } from "../../stats/types.ts"
import { nightTitles, type NightTitlesInput } from "../night-titles.ts"

export const numbersOf = (
  playerId: string,
  change: Partial<PlayerStats> = {}
): PlayerStats => ({
  ...{ playerId, matches: 4, wins: 0, draws: 0, losses: 0, points: 0 },
  ...{ goals: 0, penaltyGoals: 0, assists: 0, ownGoals: 0 },
  ...{ penaltiesTaken: 0, penaltiesScored: 0, penaltiesSaved: 0 },
  ...{ playedS: 2400, goalkeeperMatches: 0, goalkeeperWins: 0 },
  ...{ goalsConceded: 0, cleanSheets: 0 },
  ...change,
})

/** `top_scorer: ana 3, bia 3`, one line for each title. */
export function titlesOf(night: Partial<NightTitlesInput>): string[] {
  return nightTitles({
    ...{ stats: [], championPlayerIds: [], eloChanges: [], previousNights: [] },
    ...{ goalkeeperMode: "per_team", ...night },
  }).map(
    ({ type, winners }) =>
      `${type}: ${winners.map(({ playerId, value }) => `${playerId} ${String(value)}`).join(", ")}`
  )
}
