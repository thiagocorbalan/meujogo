import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { clockLabel, received, serverTimeNow } from "./server-clock"

const SERVER_NOW = "2026-11-10T23:05:00.000Z"

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
})

afterEach(() => {
  vi.useRealTimers()
})

test("goes on from the hour of the server, whatever the clock of the device says", () => {
  const answer = received({ serverNow: SERVER_NOW })
  vi.advanceTimersByTime(2_000)
  expect(new Date(serverTimeNow(answer)).toISOString()).toBe("2026-11-10T23:05:02.000Z")

  vi.setSystemTime(Date.UTC(2001, 0))
  vi.advanceTimersByTime(1_000)
  expect(new Date(serverTimeNow(answer)).toISOString()).toBe("2026-11-10T23:05:03.000Z")
})

test.each([
  [192, "3:12"],
  [102, "1:42"],
  [9, "0:09"],
  [600, "10:00"],
])("%i seconds are %s", (seconds, label) => {
  expect(clockLabel(seconds)).toBe(label)
})
