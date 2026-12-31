import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { clockLabel, deviceMoment, received, serverTimeNow } from "./device-clock"
import { isInDoubt } from "./server-clock"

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

describe("the clock on the wall and the other one come apart", () => {
  const answer = () => received({ serverNow: SERVER_NOW })
  const passedS = (since: ReturnType<typeof answer>) => (serverTimeNow(since) - Date.parse(SERVER_NOW)) / 1000
  /** What a clock that was changed and a device that slept look alike. */
  const jump = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000)
  const show = (state: "visible" | "hidden") => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
    document.dispatchEvent(new Event("visibilitychange"))
  }
  const JUMPS = [6, 60, 3 * 3600, -3 * 3600]

  afterEach(() => {
    show("visible")
    vi.restoreAllMocks()
  })

  test.each(JUMPS)("by %i s with the page on the screen: it was the clock that changed", (seconds) => {
    const before = answer()
    vi.advanceTimersByTime(10_000)
    jump(seconds)
    expect(passedS(before)).toBe(10)
    vi.advanceTimersByTime(5_000)

    expect(passedS(before)).toBe(15)
  })

  test.each([
    [6, 16],
    [60, 70],
    [3 * 3600, 3 * 3600 + 10],
    [-3 * 3600, 10],
  ])("by %i s with the page hidden: the device slept, and no time goes back", (seconds, passed) => {
    const before = answer()
    vi.advanceTimersByTime(10_000)
    show("hidden")
    jump(seconds)
    expect(passedS(before)).toBe(passed)
    show("visible")

    expect(passedS(before)).toBe(passed)
  })

  test("a change on the screen is not taken for sleep when the page is hidden after it", () => {
    const before = answer()
    jump(60)
    show("hidden")
    vi.advanceTimersByTime(3_000)
    show("visible")

    expect(passedS(before)).toBe(3)
  })

  test("many short sleeps add up", () => {
    const before = answer()
    show("hidden")
    for (let times = 0; times < 10; times += 1) {
      jump(1.5)
      deviceMoment()
    }
    show("visible")

    expect(passedS(before)).toBe(15)
  })

  test.each<[string, () => void, () => void]>([
    ["frozen", () => document.dispatchEvent(new Event("freeze")), () => document.dispatchEvent(new Event("resume"))],
    [
      "kept to go back to",
      () => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
      () => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    ],
  ])("the page that was %s slept too", (_, leave, comeBack) => {
    const before = answer()
    leave()
    jump(60)
    comeBack()
    expect(passedS(before)).toBe(60)
    jump(60)

    expect(passedS(before)).toBe(60)
  })

  test.each([
    ["visible", 60],
    ["visible", -60],
    ["hidden", 60],
    ["hidden", -60],
  ] as const)("tells that what came before it is in doubt: %s, %i s", (state, seconds) => {
    const before = answer()
    expect(isInDoubt(before, deviceMoment())).toBe(false)
    vi.advanceTimersByTime(1_000)
    show(state)
    jump(seconds)
    show("visible")

    expect(isInDoubt(before, deviceMoment())).toBe(true)
    expect(isInDoubt(answer(), deviceMoment())).toBe(false)
  })
})

test("a small adjustment of the clock on the wall is not time that passed", () => {
  const answer = received({ serverNow: SERVER_NOW })
  vi.advanceTimersByTime(10_000)
  vi.setSystemTime(Date.now() + 1_500)

  expect(new Date(serverTimeNow(answer)).toISOString()).toBe("2026-11-10T23:05:10.000Z")
})
