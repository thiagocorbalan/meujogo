import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireCancelable } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import type { SessionCanceler } from "./ports/session-canceler.js"
import type { SessionRef } from "./ports/session-finder.js"
import type { SessionLock } from "./ports/session-lock.js"

export class CancelSession {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly canceler: SessionCanceler,
    private readonly now: () => Date
  ) {}

  execute(ref: SessionRef): Promise<Session> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      if (session.status === "canceled") return session
      requireCancelable(session.status)
      await this.canceler.cancel(ref, this.now())
      return { ...session, status: "canceled" }
    })
  }
}
