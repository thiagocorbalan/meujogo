import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { planMatches } from "../domain/match-plan.js"
import { requireTeamsUnlocked } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { DrawWriter } from "./ports/draw-writer.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"

export class ReopenAttendance {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly writer: DrawWriter,
    private readonly updates: LiveUpdates
  ) {}

  async execute({
    changedBy,
    ...ref
  }: SessionRef & { readonly changedBy: string }): Promise<Session> {
    const { session, hasChanged } = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireTeamsUnlocked(session.status)
      if (session.status === "preparing") return { session, hasChanged: false }
      const plan = planMatches("short", session.config)
      await this.writer.discardDraw(ref, plan, changedBy)
      return {
        session: { ...session, ...plan, status: "preparing" } as const,
        hasChanged: true,
      }
    })
    if (hasChanged) {
      this.updates.publish({
        ...ref,
        changes: ["session", "attendance", "teams"],
      })
    }
    return session
  }
}
