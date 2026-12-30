import { describe, expect, it } from "vitest"
import {
  aroundTheDayOf,
  dayAndHourOf,
  isSameDay,
  nextWeeklyDate,
} from "./game-day.js"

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

describe("nextWeeklyDate (UC-06)", () => {
  const now = saoPaulo("2026-12-29T12:00")

  it.each([
    ["a day ago", "2026-12-28T20:30", "2027-01-04T20:30"],
    ["a week ago, later in the day", "2026-12-22T20:30", "2026-12-29T20:30"],
    ["a week ago, earlier in the day", "2026-12-22T09:00", "2027-01-05T09:00"],
    ["exactly a week ago", "2026-12-22T12:00", "2027-01-05T12:00"],
    ["exactly now", "2026-12-29T12:00", "2027-01-05T12:00"],
    ["three weeks ago", "2026-12-08T20:30", "2026-12-29T20:30"],
    ["later today", "2026-12-29T20:30", "2027-01-05T20:30"],
    ["three weeks ahead", "2027-01-19T20:30", "2027-01-26T20:30"],
  ])("after a game %s", (_when, last, next) => {
    expect(nextWeeklyDate(saoPaulo(last), now)).toEqual(saoPaulo(next))
  })

  it.each([
    ["2018-10-31T20:00-03:00", "2018-11-01T12:00Z", "2018-11-07T20:00-02:00"],
    ["2018-02-14T20:00-02:00", "2018-02-15T12:00Z", "2018-02-21T20:00-03:00"],
    ["2018-12-26T20:00-02:00", "2026-12-29T15:00Z", "2026-12-30T20:00-03:00"],
    ["2018-12-25T20:00-02:00", "2026-12-29T22:30Z", "2026-12-29T20:00-03:00"],
    ["2018-10-31T20:00-03:00", "2018-11-07T22:30Z", "2018-11-14T20:00-02:00"],
    ["2018-02-14T20:00-02:00", "2018-02-21T22:30Z", "2018-02-21T20:00-03:00"],
  ])(
    "keeps the time when the clock changes, from %s, at %s, to %s",
    (last, at, next) => {
      expect(nextWeeklyDate(new Date(last), new Date(at))).toEqual(
        new Date(next)
      )
    }
  )
})

describe("dayAndHourOf, in São Paulo", () => {
  it.each([
    ["2027-01-05T20:00", "05/01 às 20h"],
    // The next day in UTC.
    ["2027-01-05T22:30", "05/01 às 22h30"],
    ["2027-01-05T09:05", "05/01 às 9h05"],
    ["2027-01-05T01:00", "05/01 à 1h"],
    ["2027-01-05T00:00", "05/01 à 0h"],
  ])("writes %s as %s", (time, expected) => {
    expect(dayAndHourOf(saoPaulo(time))).toBe(expected)
  })
})
