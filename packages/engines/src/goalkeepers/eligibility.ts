import { teamDefendedBy } from "./slots.ts"
import type {
  FieldTeams,
  GoalkeeperRequest,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"

export function canBeGuest(
  player: SessionPlayer,
  slot: GoalkeeperSlot,
  match: FieldTeams
): boolean {
  return (
    player.situation === "waiting_team" &&
    teamDefendedBy(slot, match) !== undefined
  )
}

export function canLeaveTheLine(
  player: SessionPlayer,
  slot: GoalkeeperSlot,
  match: FieldTeams
): boolean {
  return (
    player.situation === "on_field" &&
    player.teamId === teamDefendedBy(slot, match)
  )
}

export function canKeepGoal(
  player: SessionPlayer,
  slot: GoalkeeperSlot,
  match: FieldTeams
): boolean {
  return (
    player.situation === "available_goalkeeper" ||
    canBeGuest(player, slot, match) ||
    canLeaveTheLine(player, slot, match)
  )
}

export function canTakeTheLine({ situation }: SessionPlayer): boolean {
  return situation === "waiting_team" || situation === "queue"
}

export function peopleIn(requests: readonly GoalkeeperRequest[]): string[] {
  return requests.flatMap(({ playerId, replacementId }) =>
    replacementId === undefined ? [playerId] : [playerId, replacementId]
  )
}
