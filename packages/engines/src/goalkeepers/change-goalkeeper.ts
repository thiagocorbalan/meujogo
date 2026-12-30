import { assertUniqueIds } from "../draw/validation.ts"
import { placeGoalkeeper } from "./place-goalkeeper.ts"
import { refused } from "./refused.ts"
import { findAssignment, goalkeeperSlots, isSameSlot } from "./slots.ts"
import type {
  FieldTeams,
  GoalkeeperAssignment,
  GoalkeeperMode,
  GoalkeeperRefused,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"
import {
  assertOnePersonPerSlot,
  assertTeamsOfTheSession,
} from "./validation.ts"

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
  /** Without it, a team whose field player goes to the goal is one short. */
  readonly replacementId?: string | undefined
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
}: ChangeGoalkeeperInput): GoalkeeperChanged | GoalkeeperRefused {
  const slots = goalkeeperSlots(mode, teamIds)
  assertTeamsOfTheSession(match, teamIds)
  assertUniqueIds("players", players)
  assertOnePersonPerSlot(assignments)

  if (mode === "none") return refused("mode_has_no_goalkeeper")
  if (!slots.some((known) => isSameSlot(known, slot))) {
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
