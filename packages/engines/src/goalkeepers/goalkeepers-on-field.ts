import { assertDifferentTeams, type FieldTeams } from "../field-teams.ts"
import { teamDefendedBy } from "./slots.ts"
import type { GoalkeeperAssignment, GoalkeeperMode } from "./types.ts"
import { assertSlotsOfMode } from "./validation.ts"

export interface GoalkeepersOnFieldInput {
  readonly mode: GoalkeeperMode
  readonly assignments: readonly GoalkeeperAssignment[]
  readonly match: FieldTeams
}

export interface GoalkeepersOnField {
  readonly teamA: GoalkeeperAssignment | null
  readonly teamB: GoalkeeperAssignment | null
}

export function goalkeepersOnField({
  mode,
  assignments,
  match,
}: GoalkeepersOnFieldInput): GoalkeepersOnField {
  assertDifferentTeams(match)
  assertSlotsOfMode(assignments, mode)

  const goalkeeperOf = (teamId: string) =>
    assignments.find(({ slot }) => teamDefendedBy(slot, match) === teamId) ??
    null
  return {
    teamA: goalkeeperOf(match.teamAId),
    teamB: goalkeeperOf(match.teamBId),
  }
}
