import { describe, expect, it } from "vitest"
import { pauseAt, resumeAfter } from "./change-clock.ts"
import { playedSeconds } from "./played-seconds.ts"
import {
  PAUSE_1,
  PAUSE_2,
  PAUSE_3,
  clockWith,
  pause,
  second,
} from "./testing/clocks.ts"
import type { ClockChange, MatchClock } from "./types.ts"

function clockOf(change: ClockChange): MatchClock {
  if (!change.accepted) throw new Error(`refused: ${change.refusal}`)
  return change.clock
}

const refusedAs = (refusal: string) => ({ accepted: false, refusal })

describe("pauseAt (RN-072)", () => {
  const request = { clientEventId: PAUSE_1, playedS: 60 }

  it("opens a pause when the second was played, not when the request came", () => {
    const clock = clockOf(pauseAt(clockWith([]), request, second(300)))
    expect(clock.pauses).toEqual([pause(PAUSE_1, 60, null)])
    expect(playedSeconds(clock, second(500))).toBe(60)
  })

  it("adds to the pauses that are over, and keeps the received clock as it was", () => {
    const before = clockWith([pause(PAUSE_1, 60, 100)])
    const change = pauseAt(
      before,
      { clientEventId: PAUSE_2, playedS: 90 },
      second(140)
    )
    expect(clockOf(change).pauses).toEqual([
      pause(PAUSE_1, 60, 100),
      pause(PAUSE_2, 130, null),
    ])
    expect(before.pauses).toHaveLength(1)
  })

  it("changes nothing when repeated, while paused and after resumed", () => {
    for (const clock of [
      clockWith([pause(PAUSE_1, 60, null)]),
      clockWith([pause(PAUSE_1, 60, 100)]),
      clockWith([pause(PAUSE_1, 60, 100), pause(PAUSE_2, 130, null)]),
      { ...clockWith([pause(PAUSE_1, 60, 100)]), endedAt: second(200) },
    ]) {
      const repeated = pauseAt(clock, request, second(300))
      expect(clockOf(repeated)).toBe(clock)
    }
  })

  it("keeps the pause of who paused first", () => {
    const clock = clockWith([pause(PAUSE_1, 60, null)])
    const change = pauseAt(
      clock,
      { clientEventId: PAUSE_2, playedS: 60 },
      second(70)
    )
    expect(clockOf(change)).toBe(clock)
  })

  it("accepts up to 5 seconds ahead of the server, and never pauses in the future", () => {
    const now = second(58)
    const ahead = pauseAt(clockWith([]), { ...request, playedS: 63 }, now)
    expect(clockOf(ahead).pauses).toEqual([pause(PAUSE_1, 58, null)])
    expect(pauseAt(clockWith([]), { ...request, playedS: 64 }, now)).toEqual(
      refusedAs("impossible_played_second")
    )
  })

  it("refuses a second before the last pause", () => {
    const clock = clockWith([pause(PAUSE_1, 60, 100)])
    const earlier = { clientEventId: PAUSE_2, playedS: 59 }
    expect(pauseAt(clock, earlier, second(200))).toEqual(
      refusedAs("impossible_played_second")
    )
  })

  it("starts where the last pause ended, for the second in which it was", () => {
    const clock = clockWith([pause(PAUSE_1, 60.4, 100)])
    const again = { clientEventId: PAUSE_2, playedS: 60 }
    expect(clockOf(pauseAt(clock, again, second(100.3))).pauses).toEqual([
      pause(PAUSE_1, 60.4, 100),
      pause(PAUSE_2, 100, null),
    ])
  })

  it.each([-1, 1.5, Number.NaN])("refuses %s as a second", (playedS) => {
    expect(pauseAt(clockWith([]), { ...request, playedS }, second(70))).toEqual(
      refusedAs("impossible_played_second")
    )
  })

  it("refuses a new pause in a match that ended", () => {
    const ended = { ...clockWith([]), endedAt: second(200) }
    expect(pauseAt(ended, request, second(300))).toEqual(
      refusedAs("match_ended")
    )
  })
})

describe("resumeAfter (RN-072)", () => {
  const paused = clockWith([pause(PAUSE_1, 60, null)])
  const request = { clientEventId: PAUSE_1, playedS: 60, pausedForS: 40 }

  it("closes the pause after the time it took on the device", () => {
    const clock = clockOf(resumeAfter(paused, request, second(300)))
    expect(clock.pauses).toEqual([pause(PAUSE_1, 60, 100)])
    expect(playedSeconds(clock, second(300))).toBe(260)
  })

  it("closes only the cited pause", () => {
    const clock = clockWith([
      pause(PAUSE_1, 60, 100),
      pause(PAUSE_2, 130, null),
    ])
    const change = resumeAfter(
      clock,
      { clientEventId: PAUSE_2, playedS: 90, pausedForS: 10 },
      second(300)
    )
    expect(clockOf(change).pauses).toEqual([
      pause(PAUSE_1, 60, 100),
      pause(PAUSE_2, 130, 140),
    ])
  })

  it("changes nothing when repeated, also with another length, a new pause or the end", () => {
    const repeated = { ...request, pausedForS: 200 }
    for (const clock of [
      clockWith([pause(PAUSE_1, 60, 100)]),
      clockWith([pause(PAUSE_1, 60, 100), pause(PAUSE_2, 130, null)]),
      { ...clockWith([pause(PAUSE_1, 60, 100)]), endedAt: second(200) },
    ]) {
      expect(clockOf(resumeAfter(clock, repeated, second(300)))).toBe(clock)
    }
  })

  it("accepts from zero to the real time since the pause", () => {
    const now = second(100)
    const resumedAfter = (pausedForS: number) =>
      resumeAfter(paused, { ...request, pausedForS }, now)

    expect(clockOf(resumedAfter(0)).pauses).toEqual([pause(PAUSE_1, 60, 60)])
    expect(clockOf(resumedAfter(40)).pauses).toEqual([pause(PAUSE_1, 60, 100)])
    for (const impossible of [-1, 41, 1.5, Number.NaN]) {
      expect(resumedAfter(impossible)).toEqual(
        refusedAs("impossible_pause_length")
      )
    }
  })

  it("rounds the real time up to the second, and never resumes in the future", () => {
    const now = second(99.2)
    expect(clockOf(resumeAfter(paused, request, now)).pauses).toEqual([
      pause(PAUSE_1, 60, 99.2),
    ])
  })

  it("never ends a pause before it started, even if the clock went back", () => {
    const back = resumeAfter(
      paused,
      { ...request, pausedForS: 0 },
      second(59.5)
    )
    expect(clockOf(back).pauses).toEqual([pause(PAUSE_1, 60, 60)])
  })

  it("refuses a second that was not played", () => {
    expect(
      resumeAfter(paused, { ...request, playedS: 66 }, second(100))
    ).toEqual(refusedAs("impossible_played_second"))
  })

  it("refuses a pause that the match does not have", () => {
    expect(
      resumeAfter(paused, { ...request, clientEventId: PAUSE_3 }, second(100))
    ).toEqual(refusedAs("unknown_pause"))
  })

  it("refuses to resume a match that ended paused", () => {
    const ended = { ...paused, endedAt: second(200) }
    expect(resumeAfter(ended, request, second(300))).toEqual(
      refusedAs("match_ended")
    )
  })
})

describe("pausing and resuming without a connection", () => {
  it("ends with the time of the device, however late the requests come", () => {
    const now = second(1_000)
    let clock = clockWith([])
    clock = clockOf(
      pauseAt(clock, { clientEventId: PAUSE_1, playedS: 60 }, now)
    )
    clock = clockOf(
      resumeAfter(
        clock,
        { clientEventId: PAUSE_1, playedS: 60, pausedForS: 40 },
        now
      )
    )
    clock = clockOf(
      pauseAt(clock, { clientEventId: PAUSE_2, playedS: 90 }, now)
    )
    clock = clockOf(
      resumeAfter(
        clock,
        { clientEventId: PAUSE_2, playedS: 90, pausedForS: 30 },
        now
      )
    )

    expect(clock.pauses).toEqual([
      pause(PAUSE_1, 60, 100),
      pause(PAUSE_2, 130, 160),
    ])
    expect(playedSeconds(clock, now)).toBe(930)
  })

  it("never gives more played time than the real one, whatever the device says", () => {
    let clock = clockWith([])
    for (let elapsed = 1; elapsed <= 60; elapsed += 1) {
      const now = second(elapsed)
      const clientEventId = `pause-${String(elapsed)}`
      const playedS = playedSeconds(clock, now) + 5
      clock = clockOf(pauseAt(clock, { clientEventId, playedS }, now))
      const resume = { clientEventId, playedS, pausedForS: 0 }
      clock = clockOf(resumeAfter(clock, resume, now))
      expect(playedSeconds(clock, now)).toBeLessThanOrEqual(elapsed)
    }
  })
})
