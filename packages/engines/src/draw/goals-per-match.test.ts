import { describe, expect, it } from "vitest"
import { goalsPerMatchOf } from "./goals-per-match.ts"

describe("goalsPerMatchOf", () => {
  it("RN-218 CALC-08: a player with 5 matches or more keeps the own average", () => {
    const averages = goalsPerMatchOf([
      { id: "a", goals: 10, matches: 5 },
      { id: "b", goals: 3, matches: 12 },
    ])

    expect(averages.get("a")).toBe(2)
    expect(averages.get("b")).toBe(0.25)
  })

  it("RN-218: under 5 matches the group average counts, weighted by matches", () => {
    const averages = goalsPerMatchOf([
      { id: "veteran", goals: 2, matches: 16 },
      { id: "rookie", goals: 8, matches: 4 },
      { id: "guest", goals: 0, matches: 0 },
    ])

    expect(averages.get("veteran")).toBe(0.125)
    expect(averages.get("rookie")).toBe(0.5)
    expect(averages.get("guest")).toBe(0.5)
  })

  it("RN-218: a group without matches averages 0", () => {
    expect([...goalsPerMatchOf([{ id: "a", goals: 0, matches: 0 }])]).toEqual([
      ["a", 0],
    ])
    expect(goalsPerMatchOf([]).size).toBe(0)
  })

  it.each([
    { goals: -1, matches: 5 },
    { goals: 1.5, matches: 5 },
    { goals: Number.NaN, matches: 5 },
    { goals: 1, matches: -5 },
    { goals: 1, matches: 5.5 },
    { goals: 1, matches: Number.POSITIVE_INFINITY },
    { goals: 1, matches: 0 },
  ])("RN-218: rejects $goals goals in $matches matches", (record) => {
    expect(() => goalsPerMatchOf([{ id: "a", ...record }])).toThrow(RangeError)
  })

  it("RN-218: rejects a repeated id", () => {
    const record = { id: "a", goals: 1, matches: 5 }

    expect(() => goalsPerMatchOf([record, record])).toThrow(RangeError)
  })

  it("RN-218: rejects an id that is not text", () => {
    const id = 7 as unknown as string

    expect(() => goalsPerMatchOf([{ id, goals: 1, matches: 5 }])).toThrow(
      RangeError
    )
  })
})
