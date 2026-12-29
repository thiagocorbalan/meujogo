export const TRANSACTION_RUNNER = Symbol("TransactionRunner")

export interface TransactionRunner {
  /** Every repository called by the work joins the same transaction. */
  run<Result>(work: () => Promise<Result>): Promise<Result>
}
