import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { atHour, dayLabel, fromHour, hourLabel, toClock, toInstant, weekday } from "./game-clock"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe.each([
  ["America/Sao_Paulo", 180],
  ["Asia/Tokyo", -540],
  ["America/Los_Angeles", 480],
])("on a device in %s", (timeZone, offsetInMinutes) => {
  beforeEach(() => {
    vi.stubEnv("TZ", timeZone)
    expect(new Date("2026-11-10T12:00:00Z").getTimezoneOffset()).toBe(offsetInMinutes)
  })

  test.each([
    ["2026-11-10", "20:00", "2026-11-10T23:00:00.000Z"],
    ["2026-11-10", "23:59", "2026-11-11T02:59:00.000Z"],
    ["2026-11-11", "00:01", "2026-11-11T03:01:00.000Z"],
    ["2026-12-31", "21:30", "2027-01-01T00:30:00.000Z"],
  ])("%s at %s in São Paulo is %s, both ways", (date, time, instant) => {
    expect(toInstant({ date, time })).toBe(instant)
    expect(toClock(instant)).toEqual({ date, time })
  })

  test("writes the day of São Paulo, and not the one of the device", () => {
    expect(dayLabel("2026-11-11T02:59:00.000Z")).toBe("Terça, 10/11")
    expect(dayLabel("2026-11-11T03:01:00.000Z")).toBe("Quarta, 11/11")
    expect(weekday("2026-11-14T23:00:00.000Z")).toBe("sábado")
  })
})

test("follows the daylight saving time that was in force on the day", () => {
  expect(toInstant({ date: "2018-12-04", time: "20:00" })).toBe("2018-12-04T22:00:00.000Z")
})

test.each([
  ["", "20:00"],
  ["2026-11-10", ""],
  ["275760-11-10", "20:00"],
])("%j with %j is no instant", (date, time) => {
  expect(toInstant({ date, time })).toBeNull()
})

test.each([
  ["2026-11-10T23:00:00.000Z", "20h", "das 20h", "às 20h"],
  ["2026-11-10T23:30:00.000Z", "20h30", "das 20h30", "às 20h30"],
  ["2026-11-10T12:05:00.000Z", "9h05", "das 9h05", "às 9h05"],
  ["2026-11-10T04:00:00.000Z", "1h", "da 1h", "à 1h"],
  ["2026-11-10T03:00:00.000Z", "0h", "da 0h", "à 0h"],
])("says the hour of %s as %s", (instant, hour, from, at) => {
  expect([hourLabel(instant), fromHour(instant), atHour(instant)]).toEqual([hour, from, at])
})
