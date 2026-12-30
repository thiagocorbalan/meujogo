import type { DomainError } from "../../../kernel/domain-error.js"
import {
  isGoalkeeper,
  type AttendancePlayer,
  type AttendanceSession,
} from "./attendance.js"
import {
  AttendanceChangedError,
  InvalidLineupError,
  NotEnoughPlayersError,
  TooManyPlayersError,
} from "./session-errors.js"
import type { SessionConfig } from "./session.js"

const MIN_TEAMS = 2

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

/** What the current pool can fill. */
export interface PossibleTeams {
  readonly teamCount: number
  /** For the smallest draw, which has two teams. */
  readonly missingPlayers: number
}

type SizeRule = Pick<SessionConfig, "fieldPlayersPerTeam" | "leftoverPolicy">

export interface LineupRule extends SizeRule {
  readonly possible: PossibleTeams
  /** Of the teams saved now, without who left them. */
  readonly savedSizes: readonly number[]
  /** Everyone of the pool. */
  readonly current: readonly string[]
  /** How many are in the queue. */
  readonly queued: number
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

export function playersOf<Player>(pool: DrawPool<Player>): Player[] {
  return [...pool.drawable, ...pool.waiting]
}

export function idsOf(players: readonly { readonly id: string }[]): string[] {
  return players.map(({ id }) => id)
}

/**
 * What a draw starts from: when it is no longer the same, the draw is old. The
 * order counts only in the queue.
 */
export function drawBasisOf({
  pool,
  queue,
  teams,
}: {
  readonly pool: DrawPool<Pick<AttendancePlayer, "answer"> & { id: string }>
  readonly queue: readonly { readonly id: string }[]
  /** The saved ones, which another operator may replace with the same people. */
  readonly teams: readonly {
    readonly id: string
    readonly players: readonly { readonly id: string }[]
  }[]
}): readonly unknown[] {
  const confirmed = playersOf(pool).filter(
    ({ answer }) => answer === "confirmed"
  )
  return [
    idsOf(confirmed).toSorted(),
    idsOf(queue),
    teams.map(({ id, players }) => [id, idsOf(players).toSorted()]),
  ]
}

export function requireTeamCount({
  teamCount,
  missingPlayers,
}: PossibleTeams): number {
  if (missingPlayers > 0) throw new NotEnoughPlayersError(missingPlayers)
  return teamCount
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
  const distributes = leftoverPolicy === "distribute"
  const leftovers = distributes ? 0 : drawable - teamCount * fieldPlayersPerTeam
  const largestTeam = distributes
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

/** For a screen that opens with the saved teams, which may have changed since. */
export function requireSavedLineup(lineup: Lineup, saved: Lineup): void {
  const isSaved =
    lineup.teams.length === saved.teams.length &&
    lineup.teams.every((team, index) =>
      areSamePeople(team, saved.teams[index] ?? [])
    ) &&
    lineup.queue.length === saved.queue.length &&
    lineup.queue.every((id, index) => id === saved.queue[index])
  if (!isSaved) throw new AttendanceChangedError()
}

export function requireLineup(lineup: Lineup, rule: LineupRule): void {
  const refusal = refusalOf(lineup, rule)
  if (refusal) throw refusal
}

export function isSavable(lineup: Lineup, rule: LineupRule): boolean {
  return refusalOf(lineup, rule) === null
}

function refusalOf(lineup: Lineup, rule: LineupRule): DomainError | null {
  const { missingPlayers, teamCount } = rule.possible
  if (!hasRightPeople(lineup, rule) || lineup.teams.length < MIN_TEAMS) {
    return new InvalidLineupError()
  }
  if (hasSavedSizes(lineup, rule)) return null
  if (missingPlayers > 0) return new NotEnoughPlayersError(missingPlayers)
  // Who arrives after the draw may fill one more team, but does not force it.
  const teamCounts = [teamCount, rule.savedSizes.length]
  const hasRightSizes =
    teamCounts.includes(lineup.teams.length) && hasTeamSizes(lineup, rule)
  return hasRightSizes ? null : new InvalidLineupError()
}

/** Who gives up leaves a spot, and the others can still change places. */
function hasSavedSizes({ teams }: Lineup, { savedSizes }: LineupRule): boolean {
  const bySize = (one: number, other: number) => one - other
  const sizes = teams.map(({ length }) => length).toSorted(bySize)
  const saved = savedSizes.toSorted(bySize)
  return (
    sizes.length === saved.length &&
    sizes.every((size, index) => size === saved[index])
  )
}

function hasRightPeople(
  { teams, queue }: Lineup,
  { current, goalkeepers }: LineupRule
): boolean {
  const inTeams = teams.flat()
  return (
    areSamePeople([...inTeams, ...queue], current) &&
    !inTeams.some((id) => goalkeepers.includes(id))
  )
}

function hasTeamSizes(lineup: Lineup, rule: LineupRule): boolean {
  return rule.leftoverPolicy === "distribute"
    ? isDistributed(lineup, rule)
    : lineup.teams.every(({ length }) => length === rule.fieldPlayersPerTeam)
}

function isDistributed(
  { teams, queue }: Lineup,
  { fieldPlayersPerTeam, queued }: LineupRule
): boolean {
  const sizes = teams.map(({ length }) => length)
  const smallest = Math.min(...sizes)
  return (
    smallest >= fieldPlayersPerTeam &&
    Math.max(...sizes) - smallest <= 1 &&
    queue.length <= queued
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
