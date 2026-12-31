import { describe, expect, it } from "vitest"
import { endClock } from "./end-clock.ts"
import {
  PAUSE_1,
  PAUSE_2,
  clockWith,
  pause,
  second,
} from "./testing/clocks.ts"

describe("endClock", () => {
  it("ends now and closes the open pause at the same instant", () => {
    const clock = clockWith([
      pause(PAUSE_1, 60, 100),
      pause(PAUSE_2, 130, null),
    ])
    expect(endClock(clock, second(200))).toEqual({
      ...clock,
      endedAt: second(200),
      pauses: [pause(PAUSE_1, 60, 100), pause(PAUSE_2, 130, 200)],
    })
  })

  it.each([
    { last: "the start", pauses: [], end: 0 },
    { last: "a resume", pauses: [pause(PAUSE_1, 60, 100)], end: 100 },
    { last: "an open pause", pauses: [pause(PAUSE_1, 60, null)], end: 60 },
  ])("never ends before $last when the clock went back", ({ pauses, end }) => {
    expect(endClock(clockWith(pauses), second(-1)).endedAt).toBe(second(end))
  })

  it("closes the pause that a match already over left open", () => {
    const ended = {
      ...clockWith([pause(PAUSE_1, 60, null)]),
      endedAt: second(200),
    }
    expect(endClock(ended, second(200)).pauses).toEqual([
      pause(PAUSE_1, 60, 200),
    ])
  })
})
