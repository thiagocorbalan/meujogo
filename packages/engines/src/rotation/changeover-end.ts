import { assertIntegerAtLeast } from "../validation.ts"

const MINUTE_MS = 60_000

export interface ChangeoverEndInput {
  /** In milliseconds, as the answer. */
  readonly lastFinishedAt: number
  readonly changeoverMin: number
}

export function changeoverEnd({
  lastFinishedAt,
  changeoverMin,
}: ChangeoverEndInput): number {
  assertIntegerAtLeast("changeoverMin", changeoverMin, 0)
  return lastFinishedAt + changeoverMin * MINUTE_MS
}
