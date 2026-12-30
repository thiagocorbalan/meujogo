import { goalkeeperLimit } from "@meujogo/engines"
import { isGoalkeeper, type AttendanceSession } from "../domain/attendance.js"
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

export function measureTeams({
  players,
  teams,
}: Roster): (RosterTeam & TeamSize)[] {
  return teams.map((team) => ({
    ...team,
    size: players.filter(({ teamId }) => teamId === team.id).length,
  }))
}

/** Who enters the queue goes after everyone, whatever the gaps. */
export function endOfQueue(players: readonly RosterPlayer[]): number {
  return (
    Math.max(0, ...players.map(({ queuePosition }) => queuePosition ?? 0)) + 1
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

export const NO_TEAM_ON_FIELD: readonly string[] = []
