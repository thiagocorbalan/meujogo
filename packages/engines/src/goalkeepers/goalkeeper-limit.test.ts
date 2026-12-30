import { describe, expect, it } from "vitest"
import { goalkeeperLimit } from "./goalkeeper-limit.ts"

describe("goalkeeperLimit", () => {
  it.each([
    { mode: "fixed", maxTeams: 2, limit: 2 },
    { mode: "fixed", maxTeams: 6, limit: 2 },
    { mode: "per_team", maxTeams: 2, limit: 2 },
    { mode: "per_team", maxTeams: 6, limit: 6 },
    { mode: "none", maxTeams: 6, limit: null },
  ] as const)(
    "RN-036: $mode with at most $maxTeams teams takes $limit goalkeepers",
    ({ mode, maxTeams, limit }) => {
      expect(goalkeeperLimit({ mode, maxTeams })).toBe(limit)
    }
  )

  it.each([1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "RN-036: rejects %s as the maximum of teams",
    (maxTeams) => {
      expect(() => goalkeeperLimit({ mode: "per_team", maxTeams })).toThrow(
        RangeError
      )
    }
  )
})
