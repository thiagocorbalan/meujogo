import type { VestColor } from "../../domain/team-colors.js"
import type { SessionRef } from "../session-ref.js"

export const VEST_SET_READER = Symbol("VestSetReader")

export interface VestSetReader {
  /** The one that the venue of the session has now. */
  readVestSet(ref: SessionRef): Promise<readonly VestColor[]>
}
