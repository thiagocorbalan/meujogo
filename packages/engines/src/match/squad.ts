import type { FieldTeams } from "../field-teams.ts"
import type { GoalkeeperMode } from "../goalkeepers/types.ts"

/** What the session says of a player, on the field or not. */
export interface SquadPlayer {
  readonly playerId: string
  /** Null for who did not answer. Who left the group is `inactive`, whatever the answer. */
  readonly status:
    "confirmed" | "queued" | "injured" | "declined" | "inactive" | null
  readonly teamId: string | null
  readonly position: "outfield" | "goalkeeper"
}

/** What the match alone does not know, and decides who can enter it. */
export interface Squad {
  readonly goalkeeperMode: GoalkeeperMode
  /** Of the teams that wait: they do not go to another goal. */
  readonly reservedGoalkeeperIds: readonly string[]
  /** Who is not here cannot enter. */
  readonly players: readonly SquadPlayer[]
}

/** The same while a match is played. */
export interface MatchSquad extends Squad {
  /** In the line of each team, without the goalkeeper. */
  readonly playersPerTeam: number
}

/** Where somebody who can enter the field comes from. */
export type PlayerOrigin =
  | { readonly from: "queue" }
  | { readonly from: "team"; readonly teamId: string }
  /** Of a team that plays: comes back to it, and to no other. */
  | { readonly from: "team_on_field"; readonly teamId: string }
  /** Of the group, without an answer for the session. */
  | { readonly from: "group" }
  /** Free to take a goal, and never the line. */
  | { readonly from: "goalkeepers" }

/** `null` for who cannot enter. Who is on the field is up to who calls. */
export function originOf(
  { players, goalkeeperMode, reservedGoalkeeperIds }: Squad,
  playerId: string,
  match: FieldTeams | null
): PlayerOrigin | null {
  const player = findInSquad(players, playerId)
  if (!player || isAway(player)) return null
  if (reservedGoalkeeperIds.includes(playerId)) return null
  const { status, teamId } = player
  if (teamId !== null) {
    return { from: isPlaying(teamId, match) ? "team_on_field" : "team", teamId }
  }
  if (goalkeeperMode !== "none" && player.position === "goalkeeper") {
    return status === "confirmed" ? { from: "goalkeepers" } : null
  }
  if (status === "queued") return { from: "queue" }
  return status === null ? { from: "group" } : null
}

export function findInSquad(
  players: readonly SquadPlayer[],
  playerId: string
): SquadPlayer | undefined {
  return players.find((player) => player.playerId === playerId)
}

function isAway({ status }: SquadPlayer): boolean {
  return status === "injured" || status === "declined" || status === "inactive"
}

function isPlaying(teamId: string, match: FieldTeams | null): boolean {
  return teamId === match?.teamAId || teamId === match?.teamBId
}
