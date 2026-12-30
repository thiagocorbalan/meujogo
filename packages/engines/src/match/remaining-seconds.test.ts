import { describe, expect, it } from "vitest"
import { remainingSeconds } from "./remaining-seconds.ts"

describe("remainingSeconds (RN-069)", () => {
  it.each([
    [0, 600],
    [599, 1],
    [600, 0],
    [750, 0],
  ])("after %i seconds of a match of 10 minutes is %i", (playedS, left) => {
    expect(remainingSeconds({ durationMin: 10, playedS })).toBe(left)
  })

  it.each([
    { durationMin: 0, playedS: 0 },
    { durationMin: 1.5, playedS: 0 },
    { durationMin: 10, playedS: -1 },
    { durationMin: 10, playedS: 0.5 },
  ])("refuses %j", (input) => {
    expect(() => remainingSeconds(input)).toThrow(RangeError)
  })
})
