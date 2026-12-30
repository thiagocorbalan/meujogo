import { describe, expect, it } from "vitest"
import { awaitsNextMatch, type SessionProgress } from "./awaits-next-match.ts"

const session = (change: Partial<SessionProgress> = {}): SessionProgress => ({
  status: "in_progress",
  plannedMatches: 3,
  matches: [{ status: "finished" }, { status: "finished" }],
  ...change,
})

describe("awaitsNextMatch", () => {
  it("is true from the end of a match until the next one starts", () => {
    expect(awaitsNextMatch(session())).toBe(true)
  })

  it.each([
    ["in_progress", "a match is played"],
    ["awaiting_tiebreak", "somebody has to choose who stays"],
  ])("is false in a match %s, when %s", (status) => {
    const matches = [{ status: "finished" }, { status }]
    expect(awaitsNextMatch(session({ matches }))).toBe(false)
  })

  it("is false after the last planned match", () => {
    expect(awaitsNextMatch(session({ plannedMatches: 2 }))).toBe(false)
  })

  it.each(["drawn", "closed", "voided"])(
    "is false in a session that is %s",
    (status) => {
      expect(awaitsNextMatch(session({ status }))).toBe(false)
    }
  )
})
