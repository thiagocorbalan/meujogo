import { drawPoolOf, type DrawPool } from "../domain/draw.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf } from "./session-roster.js"

/** Turns a text of any length into a short one that says nothing about it. */
export type Digest = (text: string) => string

export interface CurrentPool {
  readonly roster: Roster
  readonly pool: DrawPool<RosterPlayer>
  readonly attendanceVersion: string
}

export class DrawPoolReader {
  constructor(
    private readonly rosters: RosterReader,
    private readonly digest: Digest
  ) {}

  async read(
    ref: SessionRef,
    { status, config }: Session
  ): Promise<CurrentPool> {
    const roster = await this.rosters.read(ref)
    const pool = drawPoolOf(
      { players: roster.players, queue: queueOf(roster.players) },
      { status, goalkeeperMode: config.goalkeeperMode }
    )
    return {
      roster,
      pool,
      attendanceVersion: this.digest(describeAnswers(pool)),
    }
  }
}

export function playersOf(pool: DrawPool<RosterPlayer>): RosterPlayer[] {
  return [...pool.drawable, ...pool.waiting]
}

export function idsOf(players: readonly { readonly id: string }[]): string[] {
  return players.map(({ id }) => id)
}

/** The order counts only in the queue. */
function describeAnswers(pool: DrawPool<RosterPlayer>): string {
  const players = playersOf(pool)
  const confirmed = players.filter(({ answer }) => answer === "confirmed")
  return JSON.stringify([idsOf(confirmed).toSorted(), idsOf(queueOf(players))])
}
