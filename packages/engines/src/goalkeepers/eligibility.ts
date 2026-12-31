import type { FieldTeams } from "../field-teams.ts"
import { teamDefendedBy } from "./slots.ts"
import type { GoalkeeperSlot, SessionPlayer } from "./types.ts"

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

/** `teamId` is of the team whose line has a place. */
export function canTakeTheLine(
  player: SessionPlayer,
  teamId: string | undefined
): boolean {
  switch (player.situation) {
    case "waiting_team":
    case "queue":
      return true
    case "off_field":
      return player.teamId === teamId
    default:
      return false
  }
}
