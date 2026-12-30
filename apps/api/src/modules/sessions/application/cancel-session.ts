import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireCancelable } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { SessionCanceler } from "./ports/session-canceler.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"

export class CancelSession {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly canceler: SessionCanceler,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute(ref: SessionRef): Promise<Session> {
    const { session, hasChanged } = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      if (session.status === "canceled") return { session, hasChanged: false }
      requireCancelable(session.status)
      await this.canceler.cancel(ref, this.now())
      return {
        session: { ...session, status: "canceled" } as const,
        hasChanged: true,
      }
    })
    if (hasChanged) this.updates.publish({ ...ref, changes: ["session"] })
    return session
  }
}
