import type { GoalkeeperRefused } from "./types.ts"

export function refused(
  refusal: GoalkeeperRefused["refusal"]
): GoalkeeperRefused {
  return { accepted: false, refusal }
}
