import {
  isGoalkeeper,
  type AttendancePlayer,
  type AttendanceSession,
} from "./attendance.js"
import {
  AttendanceChangedError,
  InvalidLineupError,
  TooManyPlayersError,
} from "./session-errors.js"
import type { SessionConfig } from "./session.js"

type Candidate = Pick<AttendancePlayer, "answer" | "position">

/** Everyone who has a place in the draw. */
export interface DrawPool<Player> {
  /** The ones to divide into teams, leaving the rest of them in the queue. */
  readonly drawable: readonly Player[]
  /** Stay in the queue in this order, after the ones that the draw leaves there. */
  readonly waiting: readonly Player[]
}

export interface Lineup {
  readonly teams: readonly (readonly string[])[]
  readonly queue: readonly string[]
}

type SizeRule = Pick<SessionConfig, "fieldPlayersPerTeam" | "leftoverPolicy">

export interface LineupRule extends SizeRule {
  /** The amounts of teams that are possible now. */
  readonly teamCounts: readonly number[]
  /** Everyone of the pool. */
  readonly current: readonly string[]
  readonly alreadyQueued: readonly string[]
  /** The ones of the pool that only guard the goal. */
  readonly goalkeepers: readonly string[]
}

/** `queue` has the queued ones of `players`, in order. */
export function drawPoolOf<Player extends Candidate>(
  {
    players,
    queue,
  }: { readonly players: readonly Player[]; readonly queue: readonly Player[] },
  session: Pick<AttendanceSession, "status" | "goalkeeperMode">
): DrawPool<Player> {
  const isOutfield = (player: Player) => !isGoalkeeper(player, session)
  const confirmed = players.filter(
    (player) => player.answer === "confirmed" && isOutfield(player)
  )
  if (session.status === "preparing") {
    return { drawable: confirmed, waiting: queue }
  }
  return {
    drawable: [...confirmed, ...queue.filter(isOutfield)],
    waiting: queue.filter((player) => !isOutfield(player)),
  }
}

/** A larger draw could not be saved, and would hold the server for nothing. */
export function requireDrawFits(
  {
    drawable,
    waiting,
    teamCount,
  }: {
    readonly drawable: number
    readonly waiting: number
    readonly teamCount: number
  },
  { fieldPlayersPerTeam, leftoverPolicy }: SizeRule,
  limits: { readonly teamPlayers: number; readonly queue: number }
): void {
  const isDistributed = leftoverPolicy === "distribute"
  const leftovers = isDistributed
    ? 0
    : drawable - teamCount * fieldPlayersPerTeam
  const largestTeam = isDistributed
    ? Math.ceil(drawable / teamCount)
    : fieldPlayersPerTeam
  if (largestTeam > limits.teamPlayers || leftovers + waiting > limits.queue) {
    throw new TooManyPlayersError()
  }
}

/** For the teams of a screen, which may be older than the attendance. */
export function requireCurrentPeople(
  ids: readonly string[],
  {
    current,
    groupIds,
  }: {
    readonly current: readonly string[]
    readonly groupIds: readonly string[]
  }
): void {
  const inGroup = new Set(groupIds)
  if (hasRepeated(ids) || ids.some((id) => !inGroup.has(id))) {
    throw new InvalidLineupError()
  }
  if (!areSamePeople(ids, current)) throw new AttendanceChangedError()
}

export function requireLineup(lineup: Lineup, rule: LineupRule): void {
  const { teams, queue } = lineup
  const isValid =
    areSamePeople([...teams.flat(), ...queue], rule.current) &&
    !teams.flat().some((id) => rule.goalkeepers.includes(id)) &&
    rule.teamCounts.includes(teams.length) &&
    (rule.leftoverPolicy === "distribute"
      ? isDistributed(lineup, rule)
      : teams.every(({ length }) => length === rule.fieldPlayersPerTeam))
  if (!isValid) throw new InvalidLineupError()
}

function isDistributed(
  { teams, queue }: Lineup,
  { fieldPlayersPerTeam, alreadyQueued }: LineupRule
): boolean {
  const sizes = teams.map(({ length }) => length)
  const smallest = Math.min(...sizes)
  return (
    smallest >= fieldPlayersPerTeam &&
    Math.max(...sizes) - smallest <= 1 &&
    queue.every((id) => alreadyQueued.includes(id))
  )
}

function areSamePeople(
  ids: readonly string[],
  others: readonly string[]
): boolean {
  const expected = new Set(others)
  return (
    !hasRepeated(ids) &&
    ids.length === expected.size &&
    ids.every((id) => expected.has(id))
  )
}

function hasRepeated(ids: readonly string[]): boolean {
  return new Set(ids).size < ids.length
}
