import { describe, expect, it } from "vitest"
import { instantOfPlayedSecond, playedSeconds } from "./played-seconds.ts"
import { PAUSE_1, PAUSE_2, clockWith, pause, second } from "./testing/clocks.ts"

describe("playedSeconds (RN-062, RN-072)", () => {
  it("is the time since the start, in whole seconds, without pauses", () => {
    expect(playedSeconds(clockWith([]), second(90))).toBe(90)
    expect(playedSeconds(clockWith([]), second(90) + 999)).toBe(90)
  })

  it("takes out one pause", () => {
    const clock = clockWith([pause(PAUSE_1, 60, 100)])
    expect(playedSeconds(clock, second(130))).toBe(90)
  })

  it("takes out several pauses, in any order", () => {
    const clock = clockWith([pause(PAUSE_2, 200, 230), pause(PAUSE_1, 60, 100)])
    expect(playedSeconds(clock, second(300))).toBe(230)
  })

  it("stops at an open pause", () => {
    const clock = clockWith([pause(PAUSE_1, 60, null)])
    expect(playedSeconds(clock, second(61))).toBe(60)
    expect(playedSeconds(clock, second(9_000))).toBe(60)
  })

  it("stops at the end of the match", () => {
    const clock = {
      ...clockWith([pause(PAUSE_1, 60, 100)]),
      endedAt: second(400),
    }
    expect(playedSeconds(clock, second(9_000))).toBe(360)
  })

  it("is the same for a match that ended paused, with the pause open or closed at the end", () => {
    const endedAt = second(400)
    const open = { ...clockWith([pause(PAUSE_1, 60, null)]), endedAt }
    const closed = { ...clockWith([pause(PAUSE_1, 60, 400)]), endedAt }
    expect(playedSeconds(open, second(500))).toBe(60)
    expect(playedSeconds(closed, second(500))).toBe(60)
  })

  it("is what it was then, read at an instant before or inside a pause", () => {
    const clock = clockWith([pause(PAUSE_1, 60, 100)])
    expect(playedSeconds(clock, second(40))).toBe(40)
    expect(playedSeconds(clock, second(80))).toBe(60)
  })

  it("is never negative, even by a clock behind the start", () => {
    expect(playedSeconds(clockWith([]), second(-3))).toBe(0)
  })

  it("is never more than the time since the start, nor goes back", () => {
    const clock = clockWith([pause(PAUSE_1, 0, 7), pause(PAUSE_2, 7, 20)])
    let last = 0
    for (let elapsed = 0; elapsed <= 40; elapsed += 1) {
      const played = playedSeconds(clock, second(elapsed))
      expect(played).toBeLessThanOrEqual(elapsed)
      expect(played).toBeGreaterThanOrEqual(last)
      last = played
    }
    expect(last).toBe(20)
  })

  it.each([
    ["ends before it starts", [pause(PAUSE_1, 60, 59)]],
    ["starts before the match", [pause(PAUSE_1, -1, 10)]],
    ["overlaps another", [pause(PAUSE_1, 10, 50), pause(PAUSE_2, 49, 60)]],
    [
      "comes after an open one",
      [pause(PAUSE_1, 10, null), pause(PAUSE_2, 49, 60)],
    ],
    ["repeats an id", [pause(PAUSE_1, 10, 20), pause(PAUSE_1, 30, 40)]],
    ["has no instant", [pause(PAUSE_1, Number.NaN, 20)]],
  ])("refuses a pause that %s", (_, pauses) => {
    expect(() => playedSeconds(clockWith(pauses), second(100))).toThrow(
      RangeError
    )
  })

  it("refuses an end before the start and a clock that is not a number", () => {
    const ended = { ...clockWith([]), endedAt: second(-1) }
    expect(() => playedSeconds(ended, second(10))).toThrow(RangeError)
    expect(() => playedSeconds(clockWith([]), Number.NaN)).toThrow(RangeError)
  })
})

describe("instantOfPlayedSecond", () => {
  const clock = clockWith([pause(PAUSE_1, 60, 100), pause(PAUSE_2, 200, 230)])
  const now = second(300)

  it("skips the pauses that came before", () => {
    expect(instantOfPlayedSecond(clock, 30, now)).toBe(second(30))
    expect(instantOfPlayedSecond(clock, 61, now)).toBe(second(101))
    expect(instantOfPlayedSecond(clock, 161, now)).toBe(second(231))
  })

  it("is the start of the pause for the second in which the time stopped", () => {
    expect(instantOfPlayedSecond(clock, 60, now)).toBe(second(60))
    expect(instantOfPlayedSecond(clock, 160, now)).toBe(second(200))
  })

  it("comes back to the same second, from any second that was played", () => {
    for (let played = 0; played <= 230; played += 1) {
      const instant = instantOfPlayedSecond(clock, played, now)
      expect(playedSeconds(clock, instant)).toBe(played)
    }
  })

  it("comes back to the same second around a pause in the middle of one", () => {
    const uneven = clockWith([pause(PAUSE_1, 10.4, 70.9)])
    for (let played = 0; played <= 100; played += 1) {
      const instant = instantOfPlayedSecond(uneven, played, now)
      expect(playedSeconds(uneven, instant)).toBe(played)
    }
  })

  it("is never in the future, for a second not played yet", () => {
    expect(instantOfPlayedSecond(clock, 235, now)).toBe(now)
    const paused = clockWith([pause(PAUSE_1, 60, null)])
    expect(instantOfPlayedSecond(paused, 62, now)).toBe(now)
  })

  it("is never after the end of the match", () => {
    const ended = { ...clock, endedAt: second(250) }
    expect(instantOfPlayedSecond(ended, 999, now)).toBe(second(250))
  })

  it.each([-1, 1.5, Number.NaN])("refuses %s as a second", (played) => {
    expect(() => instantOfPlayedSecond(clock, played, now)).toThrow(RangeError)
  })
})
