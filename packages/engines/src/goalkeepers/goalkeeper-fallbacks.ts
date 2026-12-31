import { assertDifferentTeams, type FieldTeams } from "../field-teams.ts"
import { assertUniqueIds } from "../validation.ts"
import { canBeGuest, canLeaveTheLine, canTakeTheLine } from "./eligibility.ts"
import { peopleIn } from "./people.ts"
import { findAssignment, teamDefendedBy } from "./slots.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"

export interface GoalkeeperFallbacksInput {
  /** The empty slot. */
  readonly slot: GoalkeeperSlot
  readonly match: FieldTeams
  readonly players: readonly SessionPlayer[]
  readonly assignments: readonly GoalkeeperAssignment[]
}

/** Player ids, in the order of `players`. */
export interface GoalkeeperFallbacks {
  /** Who can go straight to the goal. */
  readonly guests: string[]
  /** Who can leave the line for the goal, if one of `replacements` comes in. */
  readonly fieldPlayers: string[]
  readonly replacements: string[]
}

export function goalkeeperFallbacks({
  slot,
  match,
  players,
  assignments,
}: GoalkeeperFallbacksInput): GoalkeeperFallbacks {
  assertDifferentTeams(match)
  assertUniqueIds("players", players)
  if (findAssignment(assignments, slot)) {
    throw new RangeError("the slot already has a goalkeeper")
  }

  const taken = new Set(peopleIn(assignments))
  const free = players.filter(({ id }) => !taken.has(id))
  const teamId = teamDefendedBy(slot, match)
  const replacements =
    teamId === undefined
      ? []
      : free.filter((player) => canTakeTheLine(player, teamId))
  const fieldPlayers =
    replacements.length > 0
      ? free.filter((player) => canLeaveTheLine(player, slot, match))
      : []
  return {
    guests: idsOf(free.filter((player) => canBeGuest(player, slot, match))),
    fieldPlayers: idsOf(fieldPlayers),
    replacements: idsOf(replacements),
  }
}

function idsOf(players: readonly SessionPlayer[]): string[] {
  return players.map(({ id }) => id)
}
