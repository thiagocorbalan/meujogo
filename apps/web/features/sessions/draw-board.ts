import type {
  DrawPreviewResponse,
  DrawPreviewTeam,
  PlayerIdentity,
  SaveRefusal,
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
  /** Whether somebody was waiting before anybody was moved by hand. */
  hadQueue: boolean
  /** `null` until the API answers for the saved teams. */
  attendanceVersion: string | null
  /** Why these very teams cannot be saved, `null` when they can, or `undefined` until the API answers for them. */
  saveRefusal: SaveRefusal | null | undefined
  repeated: boolean
}

/** The index of a team, or the queue. */
export type Place = number | "queue"

export function savedBoard({ teams, queue }: Session): DrawBoard {
  return {
    teams: teams.map((team) => ({ ...team, summary: null })),
    queue,
    hadQueue: queue.length > 0,
    attendanceVersion: null,
    saveRefusal: undefined,
    repeated: false,
  }
}

export function boardOfPreview(preview: DrawPreviewResponse, hadQueue = preview.queue.length > 0): DrawBoard {
  return { ...preview, hadQueue }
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
    saveRefusal: undefined,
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

/** Distributing puts the leftovers in the teams, and the queue only has who was already waiting. */
export function isDistributing({ config }: Pick<Session, "config">): boolean {
  return config.leftoverPolicy === "distribute"
}

/** The order counts only in the queue. */
function placesKey(board: DrawBoard): string {
  const { teams, queue } = idsOf(board)
  return JSON.stringify([teams.map((ids) => ids.toSorted()), queue])
}

function everybodyIn({ teams, queue }: DrawBoard): PlayerIdentity[] {
  return [...teams.flatMap(({ players }) => players), ...queue]
}
