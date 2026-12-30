import { assertIntegerAtLeast } from "../validation.ts"

export interface RemainingSecondsInput {
  readonly durationMin: number
  readonly playedS: number
}

/** 0 when the time is up, also for a match that goes on after it. */
export function remainingSeconds({
  durationMin,
  playedS,
}: RemainingSecondsInput): number {
  assertIntegerAtLeast("durationMin", durationMin, 1)
  assertIntegerAtLeast("playedS", playedS, 0)
  return Math.max(0, durationMin * 60 - playedS)
}
