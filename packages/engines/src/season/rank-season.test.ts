import { describe, expect, it } from "vitest"
import { rankSeason, type SeasonRecord } from "./rank-season.ts"

function record(
  playerId: string,
  points: number,
  matches: number,
  wins: number,
  goals: number
): SeasonRecord {
  return { playerId, points, matches, wins, goals }
}

const places = (records: readonly SeasonRecord[]) =>
  rankSeason(records).map(({ playerId, position }) => [playerId, position])

describe("rankSeason", () => {
  it("RN-132: puts who has more points first, whatever the rest says", () => {
    expect(
      places([record("a", 9, 3, 3, 20), record("b", 10, 30, 1, 0)])
    ).toEqual([
      ["b", 1],
      ["a", 2],
    ])
  })

  it("RN-132 CALC-09: breaks a tie in points by the rate, before the wins and the goals", () => {
    expect(places([record("a", 6, 4, 2, 9), record("b", 6, 6, 0, 0)])).toEqual([
      ["a", 1],
      ["b", 2],
    ])
    expect(places([record("a", 6, 7, 2, 9), record("b", 6, 6, 0, 0)])).toEqual([
      ["b", 1],
      ["a", 2],
    ])
  })

  it("RN-132: breaks a tie in the rate by the wins, before the goals", () => {
    expect(places([record("a", 3, 3, 0, 9), record("b", 3, 3, 1, 0)])).toEqual([
      ["b", 1],
      ["a", 2],
    ])
  })

  it("RN-132: breaks a tie in the wins by the goals", () => {
    expect(places([record("a", 3, 3, 1, 1), record("b", 3, 3, 1, 2)])).toEqual([
      ["b", 1],
      ["a", 2],
    ])
  })

  it("RN-132: shares the position of who ties in everything, and the next one skips", () => {
    expect(
      places([
        record("a", 1, 1, 0, 0),
        record("b", 3, 1, 1, 2),
        record("c", 3, 1, 1, 2),
      ])
    ).toEqual([
      ["b", 1],
      ["c", 1],
      ["a", 3],
    ])
  })

  it("compares without points the same rate with different matches", () => {
    expect(places([record("a", 0, 7, 0, 1), record("b", 0, 3, 0, 1)])).toEqual([
      ["a", 1],
      ["b", 1],
    ])
  })

  it("keeps the other numbers of who it ranks, and does not change what it received", () => {
    const records = [{ ...record("a", 3, 1, 1, 0), assists: 4 }]

    expect(rankSeason(Object.freeze(records))).toEqual([
      { ...records[0], position: 1 },
    ])
  })

  it("has nobody in a season without matches", () => {
    expect(rankSeason([])).toEqual([])
  })

  it.each([
    [record("a", 1.5, 1, 0, 0), "points of a"],
    [record("a", 0, 0, 0, 0), "matches of a"],
    [record("a", 0, 1, -1, 0), "wins of a"],
    [record("a", 0, 1, 0, Number.NaN), "goals of a"],
  ])("refuses an impossible record (%#)", (bad, message) => {
    expect(() => rankSeason([bad])).toThrow(message)
  })

  it("refuses the same player twice", () => {
    const one = record("a", 0, 1, 0, 0)
    expect(() => rankSeason([one, one])).toThrow("duplicate id in records: a")
  })
})
