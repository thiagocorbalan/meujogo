import type {
  DrawPreviewResponse,
  DrawPreviewTeam,
  PlayerIdentity,
  Session,
  TeamSummary,
} from "@meujogo/shared"

export type BoardTeam = Omit<DrawPreviewTeam, "summary"> & {
  /** `null` until the API answers for the saved teams. */
  summary: TeamSummary | null
}

/** The teams on the screen, which only the API keeps when they are saved. */
export type DrawBoard = {
  teams: readonly BoardTeam[]
  /** In order. */
  queue: readonly PlayerIdentity[]
  /** How many were in the queue before anybody was moved by hand. */
  queueSizeBefore: number
  /** `null` when the attendance changed, or was not read yet: the teams cannot be saved. */
  attendanceVersion: string | null
  repeated: boolean
}

/** The index of a team, or the queue. */
export type Place = number | "queue"

export function savedBoard({ teams, queue }: Session): DrawBoard {
  return {
    teams: teams.map((team) => ({ ...team, summary: null })),
    queue,
    queueSizeBefore: queue.length,
    attendanceVersion: null,
    repeated: false,
  }
}

export function boardOfPreview(preview: DrawPreviewResponse, queueSizeBefore = preview.queue.length): DrawBoard {
  return { ...preview, queueSizeBefore }
}

export function movePlayer(board: DrawBoard, playerId: string, to: Place): DrawBoard {
  const player = everybodyIn(board).find(({ id }) => id === playerId)
  if (!player) return board
  const placed = (players: readonly PlayerIdentity[], place: Place) => {
    const others = players.filter(({ id }) => id !== playerId)
    return place === to ? [...others, player] : others
  }
  return {
    ...board,
    teams: board.teams.map((team, index) => ({ ...team, players: placed(team.players, index) })),
    queue: placed(board.queue, "queue"),
    repeated: false,
  }
}

export function placeOf({ teams }: DrawBoard, playerId: string): Place {
  const index = teams.findIndex(({ players }) => players.some(({ id }) => id === playerId))
  return index === -1 ? "queue" : index
}

export function idsOf({ teams, queue }: DrawBoard): { teams: string[][]; queue: string[] } {
  return { teams: teams.map(({ players }) => players.map(({ id }) => id)), queue: queue.map(({ id }) => id) }
}

export function hasSamePlaces(one: DrawBoard, other: DrawBoard): boolean {
  return placesKey(one) === placesKey(other)
}

/** Only says when saving is worth trying: the API checks the teams again. */
export function canBeSaved(board: DrawBoard, session: Pick<Session, "config" | "teams">): boolean {
  const sizes = sizesOf(board.teams)
  return (
    board.attendanceVersion !== null &&
    (areComplete(sizes, session.config) || areSame(sizes, sizesOf(session.teams))) &&
    (!isDistributing(session) || board.queue.length <= board.queueSizeBefore)
  )
}

/** Distributing puts the leftovers in the teams, and the queue only has who was already waiting. */
export function isDistributing({ config }: Pick<Session, "config">): boolean {
  return config.leftoverPolicy === "distribute"
}

function areComplete(sizes: readonly number[], config: Session["config"]): boolean {
  const { fieldPlayersPerTeam } = config
  if (!isDistributing({ config })) return sizes.every((size) => size === fieldPlayersPerTeam)
  const smallest = Math.min(...sizes)
  return smallest >= fieldPlayersPerTeam && Math.max(...sizes) - smallest <= 1
}

/** A team that lost somebody can still trade players: the sizes stay as they were saved, in any order. */
function areSame(sizes: readonly number[], saved: readonly number[]): boolean {
  return sizes.length === saved.length && sizes.every((size, index) => size === saved[index])
}

function sizesOf(teams: readonly { players: readonly unknown[] }[]): number[] {
  return teams.map(({ players }) => players.length).toSorted((a, b) => a - b)
}

/** The order counts only in the queue. */
function placesKey(board: DrawBoard): string {
  const { teams, queue } = idsOf(board)
  return JSON.stringify([teams.map((ids) => ids.toSorted()), queue])
}

function everybodyIn({ teams, queue }: DrawBoard): PlayerIdentity[] {
  return [...teams.flatMap(({ players }) => players), ...queue]
}
