import type { Stay } from "../session-result.js"
import type { SessionRef } from "../session-ref.js"

export const CLOSING_READER = Symbol("ClosingReader")

export interface ClosingReader {
  /** Of every match of the session. */
  listStays(ref: SessionRef): Promise<Stay[]>
  /**
   * The ids of the players of the group whose attributes nobody rated, seen only by
   * the owner and the admins (RN-216). Without the removed ones, who take no rating.
   */
  listUnratedIds(groupId: string): Promise<ReadonlySet<string>>
}
