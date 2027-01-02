import type { DayRanking, DayScorer, PlayerIdentity } from "@meujogo/shared"
import { black, duda } from "./next-match-test-support"

/** A night without a goal, which the black won with Duda, and without the titles. */
export function rankingOf(fields: Partial<DayRanking> = {}): DayRanking {
  return {
    scorers: [],
    assists: [],
    penalties: [],
    ownGoals: [],
    champions: [{ teamId: black.id, players: [duda] }],
    titles: [],
    championPhotoUrl: null,
    ...fields,
  }
}

export function scorerOf(player: PlayerIdentity, fields: Partial<DayScorer> = {}): DayScorer {
  return { player, position: 1, goals: 1, penaltyGoals: 0, matches: 1, wins: 0, ...fields }
}
