import { assertTeamsOfTheSession } from "../field-teams.ts"
import { assertIntegerAtLeast } from "../validation.ts"
import type { MatchScore } from "./types.ts"

export function assertMatchScore(
  match: MatchScore,
  teamIds: readonly string[]
): void {
  assertTeamsOfTheSession(match, teamIds)
  assertGoals(match)
}

export function assertGoals({ goalsA, goalsB }: MatchScore): void {
  assertIntegerAtLeast("goalsA", goalsA, 0)
  assertIntegerAtLeast("goalsB", goalsB, 0)
}
