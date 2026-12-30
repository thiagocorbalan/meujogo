import { findAssignment } from "./slots.ts"
import type {
  FieldTeams,
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperSlot,
} from "./types.ts"
import { assertDifferentTeams } from "./validation.ts"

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
  if (mode === "none") return { teamA: null, teamB: null }

  const slotOfTeamA: GoalkeeperSlot =
    mode === "fixed" ? { side: "a" } : { teamId: match.teamAId }
  const slotOfTeamB: GoalkeeperSlot =
    mode === "fixed" ? { side: "b" } : { teamId: match.teamBId }
  return {
    teamA: findAssignment(assignments, slotOfTeamA) ?? null,
    teamB: findAssignment(assignments, slotOfTeamB) ?? null,
  }
}
