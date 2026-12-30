export const TRANSACTION_RUNNER = Symbol("TransactionRunner")

export interface TransactionRunner {
  /** Every repository called by the work joins the same transaction. */
  run<Result>(work: () => Promise<Result>): Promise<Result>
}

export const AFTER_COMMIT = Symbol("AfterCommit")

export interface AfterCommit {
  /**
   * Runs the effect when the outermost transaction in course commits, or right
   * away without one. What is undone takes its effects along. The effect
   * handles its own failures: by then nothing can be undone.
   */
  afterCommit(effect: () => void): void
}
