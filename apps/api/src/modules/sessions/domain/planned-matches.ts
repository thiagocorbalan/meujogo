import type { SessionConfig } from "./session.js"

export type MatchTimes = Pick<
  SessionConfig,
  | "sessionDurationMin"
  | "matchDurationMin"
  | "changeoverEnabled"
  | "changeoverMin"
>

export function countPlannedMatches({
  sessionDurationMin,
  matchDurationMin,
  changeoverEnabled,
  changeoverMin,
}: MatchTimes): number {
  const changeover = changeoverEnabled ? changeoverMin : 0
  return Math.max(
    1,
    Math.floor(sessionDurationMin / (matchDurationMin + changeover))
  )
}
