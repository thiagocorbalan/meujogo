import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { isGoalkeeper } from "../domain/attendance.js"
import { requireLineup, type Lineup } from "../domain/draw.js"
import { AttendanceChangedError } from "../domain/session-errors.js"
import { requireTeamsUnlocked } from "../domain/session-status.js"
import type { Session, SessionConfig } from "../domain/session.js"
import {
  idsOf,
  playersOf,
  type CurrentPool,
  type DrawPoolReader,
} from "./draw-pool-reader.js"
import type { DrawWriter, NewDraw } from "./ports/draw-writer.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { queueOf } from "./session-roster.js"
import { requireTeamCount } from "./team-count.js"
import { readTeamLabels } from "./team-labels.js"

export interface SaveDrawOrder extends SessionRef {
  readonly lineup: Lineup
  /** The one of the preview. */
  readonly attendanceVersion: string
  /** The account of who asked. */
  readonly changedBy: string
}

export class SaveDraw {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly pools: DrawPoolReader,
    private readonly vests: VestSetReader,
    private readonly writer: DrawWriter,
    private readonly now: () => Date
  ) {}

  execute({
    lineup,
    attendanceVersion,
    changedBy,
    ...ref
  }: SaveDrawOrder): Promise<Session> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireTeamsUnlocked(session.status)
      const current = await this.pools.read(ref, session)
      if (current.attendanceVersion !== attendanceVersion) {
        throw new AttendanceChangedError()
      }
      requireSavable(lineup, current, session.config)
      const draw = await this.toDraw(ref, lineup)
      await this.writer.saveDraw(ref, draw, { changedBy, at: this.now() })
      return { ...session, status: "drawn" }
    })
  }

  private async toDraw(
    ref: SessionRef,
    { teams, queue }: Lineup
  ): Promise<NewDraw> {
    const labels = await readTeamLabels(this.vests, ref, teams.length)
    return {
      teams: labels.map((label, index) => ({
        ...label,
        playerIds: teams[index] ?? [],
      })),
      queue,
    }
  }
}

function requireSavable(
  lineup: Lineup,
  { pool, roster }: CurrentPool,
  config: SessionConfig
): void {
  const players = playersOf(pool)
  requireLineup(lineup, {
    ...config,
    // Who arrives after the draw may fill one more team, but does not force it.
    teamCounts: [requireTeamCount(pool, config), roster.teams.length],
    current: idsOf(players),
    alreadyQueued: idsOf(queueOf(players)),
    goalkeepers: idsOf(
      players.filter((player) => isGoalkeeper(player, config))
    ),
  })
}
