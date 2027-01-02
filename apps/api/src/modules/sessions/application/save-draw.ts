import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireLineup, type Lineup } from "../domain/draw.js"
import { planMatches } from "../domain/match-plan.js"
import { requireTeamsUnlocked } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import {
  requireCurrentVersion,
  type DrawPoolLoader,
} from "./draw-pool-loader.js"
import { lineupRuleOf } from "./lineup-rule.js"
import type { DrawWriter, NewDraw } from "./ports/draw-writer.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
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
    private readonly pools: DrawPoolLoader,
    private readonly vests: VestSetReader,
    private readonly writer: DrawWriter,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute({
    lineup,
    attendanceVersion,
    changedBy,
    ...ref
  }: SaveDrawOrder): Promise<Session> {
    const drawn = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireTeamsUnlocked(session.status)
      const current = await this.pools.load(ref, session)
      requireCurrentVersion(current, attendanceVersion)
      requireLineup(lineup, lineupRuleOf(current, session.config))
      const draw = await this.toDraw(ref, lineup)
      const plan = planMatches("short", session.config)
      await this.writer.saveDraw(ref, draw, plan, {
        changedBy,
        at: this.now(),
      })
      return { ...session, ...plan, status: "drawn" } as const
    })
    this.updates.publish({
      ...ref,
      changes: ["session", "attendance", "teams"],
    })
    return drawn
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
