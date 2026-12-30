import { describe, expect, it } from "vitest"
import { scoreOf } from "./score-of.ts"
import { TEAMS, goal, missedPenalty, ownGoal } from "./testing/states.ts"

describe("scoreOf", () => {
  it("is zero to zero without events", () => {
    expect(scoreOf([], TEAMS)).toEqual({ a: 0, b: 0 })
  })

  it("adds a goal, also of a penalty, to the team of who scored", () => {
    const events = [goal(), goal({ isPenalty: true }), goal({ teamId: "B" })]
    expect(scoreOf(events, TEAMS)).toEqual({ a: 2, b: 1 })
  })

  it("adds an own goal to the other team", () => {
    const events = [ownGoal(), ownGoal(), ownGoal({ teamId: "B" })]
    expect(scoreOf(events, TEAMS)).toEqual({ a: 1, b: 2 })
  })

  it("leaves out the missed penalties and what was voided", () => {
    const events = [
      goal(),
      goal({ isVoided: true }),
      ownGoal({ isVoided: true }),
      missedPenalty(),
      missedPenalty({ result: "saved", relatedPlayerId: "keo" }),
    ]
    expect(scoreOf(events, TEAMS)).toEqual({ a: 1, b: 0 })
  })

  it("refuses an event of a team that is not in the match", () => {
    expect(() => scoreOf([goal({ teamId: "C" })], TEAMS)).toThrow(RangeError)
  })
})
