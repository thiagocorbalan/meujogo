import type { MatchChange, MatchRefusal, MatchState } from "./types.ts"

export function accepted(state: MatchState): MatchChange {
  return { accepted: true, state }
}

export function refused(refusal: MatchRefusal): MatchChange {
  return { accepted: false, refusal }
}
