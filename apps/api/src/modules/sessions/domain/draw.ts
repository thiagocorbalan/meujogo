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

export type SaveRefusal =
  | { readonly code: "not_enough_players"; readonly missingPlayers: number }
  | { readonly code: "team_size"; readonly playersPerTeam: number }
  /** When distributing, where the teams may also be 1 apart. */
  | {
      readonly code: "distributed_team_size"
      readonly minPlayersPerTeam: number
    }
  /** Too few people to fill the saved teams, which can only change places. */
  | { readonly code: "saved_team_sizes"; readonly sizes: readonly number[] }
  | { readonly code: "queue_grew"; readonly maxQueued: number }
  | { readonly code: "goalkeeper_in_team" }
  /** Only of a request that did not come from the screen. */
  | { readonly code: "invalid_teams" }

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
  const refusal = saveRefusalOf(lineup, rule)
  if (refusal) throw errorOf(refusal)
}

/** Why these teams cannot be saved, or `null` when they can. */
export function saveRefusalOf(
  lineup: Lineup,
  rule: LineupRule
): SaveRefusal | null {
  const { teams } = lineup
  const { possible, savedSizes, goalkeepers } = rule
  if (!hasRightPeople(lineup, rule) || teams.length < MIN_TEAMS) {
    return { code: "invalid_teams" }
  }
  if (teams.flat().some((id) => goalkeepers.includes(id))) {
    return { code: "goalkeeper_in_team" }
  }
  if (hasSavedSizes(lineup, rule)) return null
  if (possible.missingPlayers > 0 && savedSizes.length === 0) {
    const { missingPlayers } = possible
    return { code: "not_enough_players", missingPlayers }
  }
  // Who arrives after the draw may fill one more team, but does not force it.
  if (![possible.teamCount, savedSizes.length].includes(teams.length)) {
    return { code: "invalid_teams" }
  }
  if (!canFill(teams.length, rule)) {
    return { code: "saved_team_sizes", sizes: savedSizes.toSorted(bySize) }
  }
  return sizeRefusalOf(lineup, rule)
}

function errorOf(refusal: SaveRefusal): DomainError {
  return refusal.code === "not_enough_players"
    ? new NotEnoughPlayersError(refusal.missingPlayers)
    : new InvalidLineupError()
}

/** Otherwise, only the saved sizes are left. */
function canFill(
  teamCount: number,
  { current, goalkeepers, fieldPlayersPerTeam }: LineupRule
): boolean {
  return current.length - goalkeepers.length >= teamCount * fieldPlayersPerTeam
}

/** Who gives up leaves a spot, and the others can still change places. */
function hasSavedSizes({ teams }: Lineup, { savedSizes }: LineupRule): boolean {
  const sizes = teams.map(({ length }) => length).toSorted(bySize)
  const saved = savedSizes.toSorted(bySize)
  return (
    sizes.length === saved.length &&
    sizes.every((size, index) => size === saved[index])
  )
}

function bySize(one: number, other: number): number {
  return one - other
}

function hasRightPeople(
  { teams, queue }: Lineup,
  { current }: LineupRule
): boolean {
  return areSamePeople([...teams.flat(), ...queue], current)
}

function sizeRefusalOf(lineup: Lineup, rule: LineupRule): SaveRefusal | null {
  if (rule.leftoverPolicy === "distribute") {
    return distributionRefusalOf(lineup, rule)
  }
  const { fieldPlayersPerTeam: playersPerTeam } = rule
  return lineup.teams.every(({ length }) => length === playersPerTeam)
    ? null
    : { code: "team_size", playersPerTeam }
}

function distributionRefusalOf(
  { teams, queue }: Lineup,
  { fieldPlayersPerTeam, queued }: LineupRule
): SaveRefusal | null {
  const sizes = teams.map(({ length }) => length)
  const smallest = Math.min(...sizes)
  if (smallest < fieldPlayersPerTeam || Math.max(...sizes) - smallest > 1) {
    return {
      code: "distributed_team_size",
      minPlayersPerTeam: fieldPlayersPerTeam,
    }
  }
  return queue.length > queued
    ? { code: "queue_grew", maxQueued: queued }
    : null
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
