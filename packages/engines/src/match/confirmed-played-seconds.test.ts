import { describe, expect, it } from "vitest"
import { confirmedPlayedSeconds } from "./confirmed-played-seconds.ts"
import {
  PAUSE_1,
  PAUSE_2,
  PAUSE_3,
  clockWith,
  pause,
  second,
} from "./testing/clocks.ts"

/** A pause from one second to another, resumed by a request of a later one. */
const received = (
  id: string,
  from: number,
  to: number | null,
  arrival: number | null = to
) => ({
  ...pause(id, from, to),
  resumeReceivedAt: arrival === null ? null : second(arrival),
})

const confirmedAt = (now: number, pauses: ReturnType<typeof received>[]) =>
  confirmedPlayedSeconds({ ...clockWith([]), pauses }, second(now))

describe("confirmedPlayedSeconds (RN-069)", () => {
  it("is the played time when nothing arrived late", () => {
    expect(confirmedAt(600, [])).toBe(600)
    expect(confirmedAt(600, [received(PAUSE_1, 60, 100)])).toBe(560)
    expect(confirmedAt(600, [received(PAUSE_1, 60, null)])).toBe(60)
  })

  it("leaves out what went by until the resume arrived, beyond the tolerance", () => {
    expect(confirmedAt(600, [received(PAUSE_1, 60, 60, 600)])).toBe(65)
    expect(confirmedAt(700, [received(PAUSE_1, 60, 60, 600)])).toBe(165)
  })

  it("has a single tolerance for all the pauses", () => {
    const pauses = [
      received(PAUSE_1, 100, 100, 103),
      received(PAUSE_2, 200, 200, 203),
      received(PAUSE_3, 300, 300, 303),
    ]
    expect(confirmedAt(600, pauses.slice(0, 1))).toBe(600)
    expect(confirmedAt(600, pauses)).toBe(596)
  })

  it("counts once the seconds that two late resumes leave out", () => {
    const pauses = [
      received(PAUSE_1, 60, 90, 400),
      received(PAUSE_2, 120, 150, 400),
    ]
    expect(confirmedAt(600, pauses)).toBe(265)
  })

  it("does not depend on the order, nor passes the instant that is asked", () => {
    const pauses = [
      received(PAUSE_2, 200, 200, 300),
      received(PAUSE_1, 60, 60, 100),
    ]
    expect(confirmedAt(600, pauses)).toBe(465)
    expect(confirmedAt(250, pauses)).toBe(165)
  })
})
