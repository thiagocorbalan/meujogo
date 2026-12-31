import { assertTeamsOfTheSession, type FieldTeams } from "../field-teams.ts"
import { assertUniqueIds } from "../validation.ts"
import { placeGoalkeeper } from "./place-goalkeeper.ts"
import { refused } from "./refused.ts"
import { findAssignment, goalkeeperSlots, includesSlot } from "./slots.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperRefused,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"
import { assertAssignments } from "./validation.ts"

export interface ChangeGoalkeeperInput {
  readonly mode: GoalkeeperMode
  readonly teamIds: readonly string[]
  readonly match: FieldTeams
  readonly players: readonly SessionPlayer[]
  readonly assignments: readonly GoalkeeperAssignment[]
  readonly slot: GoalkeeperSlot
  /** Omitted when the slot is empty. */
  readonly outPlayerId?: string | undefined
  readonly inPlayerId: string
  /**
   * Without it, a team whose field player goes to the goal is one short. In a running
   * match, also the player of the team who leaves the goal.
   */
  readonly replacementId?: string | undefined
  readonly isMatchRunning: boolean
}

export interface GoalkeeperChanged {
  readonly accepted: true
  readonly assignments: GoalkeeperAssignment[]
}

export function changeGoalkeeper({
  mode,
  teamIds,
  match,
  players,
  assignments,
  slot,
  outPlayerId,
  inPlayerId,
  replacementId,
  isMatchRunning,
}: ChangeGoalkeeperInput): GoalkeeperChanged | GoalkeeperRefused {
  const slots = goalkeeperSlots(mode, teamIds)
  assertTeamsOfTheSession(match, teamIds)
  assertUniqueIds("players", players)
  assertAssignments(assignments, slots)

  if (mode === "none") return refused("mode_has_no_goalkeeper")
  if (!includesSlot(slots, slot)) {
    return refused("unknown_slot")
  }

  const current = findAssignment(assignments, slot)
  if (current && current.playerId !== outPlayerId) return refused("slot_taken")
  if (!current && outPlayerId !== undefined) {
    return refused("player_unavailable")
  }
  if (inPlayerId === outPlayerId) return refused("player_repeated")

  const placed = placeGoalkeeper({
    request: { slot, playerId: inPlayerId, replacementId },
    otherAssignments: assignments.filter((other) => other !== current),
    match,
    players,
    freedForTheLine: isMatchRunning ? outPlayerId : undefined,
  })
  if (!placed.accepted) return placed
  return {
    accepted: true,
    assignments: current
      ? assignments.map((other) =>
          other === current ? placed.assignment : other
        )
      : [...assignments, placed.assignment],
  }
}
