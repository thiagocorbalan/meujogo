import { describe, expect, it } from "vitest"
import { rankByCount } from "./rank-by-count.ts"

const row = (name: string, assists: number, matches: number, wins: number) => ({
  name,
  assists,
  matches,
  wins,
})

/** `1x`: position and name. */
const ranking = (rows: ReturnType<typeof row>[]) =>
  rankByCount("assists", rows).map(
    ({ position, name }) => `${String(position)}${name}`
  )

describe("rankByCount, with the assists (CALC-08)", () => {
  it("puts more assists first, even with more matches and fewer wins", () => {
    expect(ranking([row("x", 1, 1, 1), row("y", 2, 3, 0)])).toEqual([
      "1y",
      "2x",
    ])
  })

  it("unties by fewer matches, even with fewer wins", () => {
    expect(ranking([row("x", 1, 2, 2), row("y", 1, 1, 0)])).toEqual([
      "1y",
      "2x",
    ])
  })

  it("unties by more wins when the matches are equal too", () => {
    expect(ranking([row("x", 1, 2, 0), row("y", 1, 2, 1)])).toEqual([
      "1y",
      "2x",
    ])
  })

  it("shares the position of who ties in everything, in the order received, and skips the next", () => {
    expect(
      ranking([row("w", 1, 2, 0), row("z", 1, 2, 1), row("x", 1, 2, 1)])
    ).toEqual(["1z", "1x", "3w"])
  })

  it("leaves out who has none", () => {
    expect(ranking([row("x", 0, 1, 1), row("y", 1, 1, 0)])).toEqual(["1y"])
  })
})
