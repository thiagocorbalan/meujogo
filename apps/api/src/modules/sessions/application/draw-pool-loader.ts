import { drawBasisOf, drawPoolOf, type DrawPool } from "../domain/draw.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf, teamsWithPlayers } from "./session-roster.js"

/** Turns a text of any length into a short one that says nothing about it. */
export type Digest = (text: string) => string

export interface CurrentPool {
  readonly roster: Roster
  readonly pool: DrawPool<RosterPlayer>
  readonly attendanceVersion: string
}

export class DrawPoolLoader {
  constructor(
    private readonly rosters: RosterReader,
    private readonly digest: Digest
  ) {}

  async load(
    ref: SessionRef,
    { status, config }: Session
  ): Promise<CurrentPool> {
    const roster = await this.rosters.read(ref)
    const queue = queueOf(roster.players)
    const pool = drawPoolOf(
      { players: roster.players, queue },
      { status, goalkeeperMode: config.goalkeeperMode }
    )
    const basis = drawBasisOf({
      pool,
      queue,
      teams: teamsWithPlayers(roster),
    })
    return {
      roster,
      pool,
      attendanceVersion: this.digest(JSON.stringify(basis)),
    }
  }
}
