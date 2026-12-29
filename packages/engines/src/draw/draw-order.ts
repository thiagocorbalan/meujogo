import { previousDivision } from "./previous-division.ts"
import type { SeededRandom } from "./seeded-random.ts"
import type { DrawInput, DrawPlayer } from "./types.ts"

// The chance of the same players every time is at most 1 in 3 to this power.
const MAX_QUEUE_DRAWS = 64

export interface DrawOrder<P> {
  /** Who plays comes first, and the rest is the queue. */
  readonly order: readonly P[]
  /** The previous team of each player who plays, when it must not repeat. */
  readonly avoided?: readonly number[]
  readonly repeated: boolean
}

/** Shuffles the players and decides what the previous teams rule out. */
export function drawOrder<P extends DrawPlayer>(
  {
    mode,
    players,
    teamCount,
    playersPerTeam,
    previousTeams = [],
  }: DrawInput<P>,
  random: SeededRandom
): DrawOrder<P> {
  const drawnCount = teamCount * playersPerTeam
  const previousIn = (order: readonly P[]) =>
    previousDivision(order.slice(0, drawnCount), playersPerTeam, previousTeams)

  const order = random.shuffle(players)
  const previous = mode === "balanced" ? previousIn(order) : undefined
  if (previous === undefined) return { order, repeated: false }
  if (playersPerTeam > 1) return { order, avoided: previous, repeated: false }
  if (players.length === drawnCount) return { order, repeated: true }

  // Teams of 1 change only with who plays, so the queue has to change.
  let redrawn = order
  for (let count = 0; count < MAX_QUEUE_DRAWS; count++) {
    redrawn = random.shuffle(players)
    if (previousIn(redrawn) === undefined) {
      return { order: redrawn, repeated: false }
    }
  }
  // The last in the queue comes first, which is always someone new.
  return { order: redrawn.reverse(), repeated: false }
}
