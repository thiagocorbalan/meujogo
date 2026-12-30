import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import type { AfterCommit } from "../../../kernel/transaction-runner.js"

/** Who publishes may be inside the transaction of another module without knowing. */
export class AfterCommitLiveUpdates implements LiveUpdates {
  constructor(
    private readonly transactions: AfterCommit,
    private readonly updates: LiveUpdates,
    private readonly reportFailure: (error: unknown) => void
  ) {}

  publish(change: SessionChange): void {
    this.attempt(() =>
      this.transactions.afterCommit(() =>
        this.attempt(() => this.updates.publish(change))
      )
    )
  }

  private attempt(work: () => void): void {
    try {
      work()
    } catch (error) {
      this.reportFailure(error)
    }
  }
}
