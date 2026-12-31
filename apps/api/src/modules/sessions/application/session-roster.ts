import { goalkeeperLimit } from "@meujogo/engines"
import { isGoalkeeper, type AttendanceSession } from "../domain/attendance.js"
import { drawPoolOf, type DrawPool } from "../domain/draw.js"
import type { Session } from "../domain/session.js"
import type { TeamSize } from "../domain/team-spots.js"
import type {
  Roster,
  RosterPlayer,
  RosterTeam,
} from "./ports/attendance-roster.js"

export function toAttendanceSession({
  status,
  startsAt,
  config: { goalkeeperMode, maxTeams },
}: Session): AttendanceSession {
  return {
    status,
    startsAt,
    goalkeeperMode,
    goalkeeperLimit: goalkeeperLimit({ mode: goalkeeperMode, maxTeams }),
  }
}

export function countGoalkeepers(
  players: readonly RosterPlayer[],
  config: Pick<AttendanceSession, "goalkeeperMode">
): number {
  return players.filter(
    (player) => player.answer === "confirmed" && isGoalkeeper(player, config)
  ).length
}

export interface TeamWithPlayers extends RosterTeam {
  readonly players: readonly RosterPlayer[]
}

/** Without who left the team. */
export function teamsWithPlayers({
  players,
  teams,
}: Roster): TeamWithPlayers[] {
  return teams.map((team) => ({
    ...team,
    players: players.filter(({ teamId }) => teamId === team.id),
  }))
}

export function measureTeams(roster: Roster): (RosterTeam & TeamSize)[] {
  return teamsWithPlayers(roster).map(({ players, ...team }) => ({
    ...team,
    size: players.length,
  }))
}

/** Who enters the queue goes after everyone, whatever the gaps. */
export function endOfQueue(players: readonly RosterPlayer[]): number {
  return (
    Math.max(0, ...players.map(({ queuePosition }) => queuePosition ?? 0)) + 1
  )
}

/** `wanted`, unless somebody else is there by now. */
export function freePlaceOf(
  players: readonly RosterPlayer[],
  wanted: number | null
): number {
  const isFree =
    wanted !== null &&
    !players.some(({ queuePosition }) => queuePosition === wanted)
  return isFree ? wanted : endOfQueue(players)
}

/** Everyone who has a place in a draw made now. */
export function poolOf(
  { players }: Roster,
  { status, config }: Pick<Session, "status" | "config">
): DrawPool<RosterPlayer> {
  return drawPoolOf(
    { players, queue: queueOf(players) },
    { status, goalkeeperMode: config.goalkeeperMode }
  )
}

/** In the order of the queue. */
export function queueOf(players: readonly RosterPlayer[]): RosterPlayer[] {
  return players
    .filter(({ answer }) => answer === "queued")
    .toSorted((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0))
}

/** For what is kept by the id of each player of the group. */
export function valueOf<Value>(
  byId: ReadonlyMap<string, Value>,
  id: string
): Value {
  const value = byId.get(id)
  if (value === undefined) throw new Error("Player is not in the group")
  return value
}
