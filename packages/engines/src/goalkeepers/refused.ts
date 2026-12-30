import type { GoalkeeperRefusal, GoalkeeperRefused } from "./types.ts"

export function refused(refusal: GoalkeeperRefusal): GoalkeeperRefused {
  return { accepted: false, refusal }
}
