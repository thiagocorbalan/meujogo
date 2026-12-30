export const READ_SNAPSHOT = Symbol("ReadSnapshot")

export interface ReadSnapshot {
  /**
   * Every repository called by the work reads the data of a single moment, and
   * none can write. It does not start inside a transaction, which already saw
   * the data of other moments.
   */
  inSnapshot<Result>(work: () => Promise<Result>): Promise<Result>
}
