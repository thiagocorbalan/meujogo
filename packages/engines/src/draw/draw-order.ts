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
  { mode, players, teamCount, previousTeams = [] }: DrawInput<P>,
  drawnCount: number,
  random: SeededRandom
): DrawOrder<P> {
  const previousIn = (order: readonly P[]) =>
    previousDivision(order.slice(0, drawnCount), teamCount, previousTeams)

  const order = random.shuffle(players)
  const previous = mode === "balanced" ? previousIn(order) : undefined
  if (previous === undefined) return { order, repeated: false }
  const hasTeamsOfOne = drawnCount === teamCount
  if (!hasTeamsOfOne) return { order, avoided: previous, repeated: false }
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
