import { score } from "../../standings/testing/night.ts"
import type { EloMatch, EloParticipation } from "../types.ts"

/** Team A against team B: `match("2-1", entered("A", "xy"), entered("B", "z"))`. */
export function match(
  goals: string,
  ...participations: readonly EloParticipation[][]
): EloMatch {
  return { ...score("AB", goals), participations: participations.flat() }
}

/** On the line, one letter for each player. */
export function entered(
  teamId: string,
  playerIds: string,
  enteredAtS = 0
): EloParticipation[] {
  return [...playerIds].map((playerId) => ({
    playerId,
    teamId,
    role: "outfield",
    enteredAtS,
  }))
}

export function inGoal(
  teamId: string,
  playerId: string,
  enteredAtS = 0
): EloParticipation[] {
  return [{ playerId, teamId, role: "goalkeeper", enteredAtS }]
}
