import { describe, expect, it } from "vitest"
import { aroundTheDayOf, isSameDay, oneWeekAfter } from "./game-day.js"

const saoPaulo = (time: string) => new Date(`${time}-03:00`)

describe("isSameDay, in São Paulo (RN-030)", () => {
  it.each([
    ["2026-12-29T00:01", "2026-12-29T23:59", true],
    ["2026-12-29T23:59", "2026-12-30T00:01", false],
    // The same day in UTC.
    ["2026-12-28T23:59", "2026-12-29T00:01", false],
    // Different days in UTC.
    ["2026-12-29T20:00", "2026-12-29T22:00", true],
    ["2026-12-29T20:00", "2027-12-29T20:00", false],
  ])("compares %s and %s: %s", (one, other, expected) => {
    expect(isSameDay(saoPaulo(one), saoPaulo(other))).toBe(expected)
  })
})

describe("aroundTheDayOf", () => {
  it.each(["2026-12-29T00:00", "2026-12-29T12:00", "2026-12-29T23:59"])(
    "covers the whole day of %s",
    (time) => {
      const { from, to } = aroundTheDayOf(saoPaulo(time))

      expect(from.getTime()).toBeLessThanOrEqual(
        saoPaulo("2026-12-29T00:00").getTime()
      )
      expect(to.getTime()).toBeGreaterThanOrEqual(
        saoPaulo("2026-12-29T23:59").getTime()
      )
    }
  )

  it("covers a day of 25 hours", () => {
    const first = new Date("2018-02-17T02:00:00Z")
    const last = new Date("2018-02-18T02:59:00Z")

    expect(isSameDay(first, last)).toBe(true)
    expect(aroundTheDayOf(first).to.getTime()).toBeGreaterThan(last.getTime())
    expect(aroundTheDayOf(last).from.getTime()).toBeLessThan(first.getTime())
  })
})

describe("oneWeekAfter (UC-06)", () => {
  it("keeps the day of the week and the time", () => {
    expect(oneWeekAfter(saoPaulo("2026-12-29T20:30"))).toEqual(
      saoPaulo("2027-01-05T20:30")
    )
  })

  it.each([
    ["2018-10-31T20:00-03:00", "2018-11-07T20:00-02:00"],
    ["2018-02-14T20:00-02:00", "2018-02-21T20:00-03:00"],
  ])("keeps the time when the clock changes, from %s to %s", (last, next) => {
    expect(oneWeekAfter(new Date(last))).toEqual(new Date(next))
  })
})
