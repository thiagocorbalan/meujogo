import { describe, expect, it } from "vitest"
import { SCORING_TYPES, scoreOf } from "./score-of.ts"
import {
  TEAMS,
  goal,
  missedPenalty,
  substitution,
  injury,
  goalkeeperChange,
  ownGoal,
} from "./testing/states.ts"
import type { MatchEvent } from "./types.ts"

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

  it("needs only the type and the team of what counts", () => {
    const events = [
      { type: "goal", teamId: "A" },
      { type: "own_goal", teamId: "A" },
    ] as const
    expect(scoreOf(events, TEAMS)).toEqual({ a: 1, b: 1 })
  })

  it("has in the list exactly the types that change the score", () => {
    const ofEachType: { [Type in MatchEvent["type"]]: MatchEvent } = {
      goal: goal(),
      own_goal: ownGoal(),
      missed_penalty: missedPenalty(),
      substitution: substitution(),
      injury: injury(),
      goalkeeper_change: goalkeeperChange(),
    }
    const changing = Object.values(ofEachType).filter((event) => {
      const { a, b } = scoreOf([event], TEAMS)
      return a + b > 0
    })
    expect(changing.map(({ type }) => type)).toEqual(["goal", "own_goal"])
    expect(SCORING_TYPES).toEqual(["goal", "own_goal"])
  })

  it("refuses an event of a team that is not in the match", () => {
    expect(() => scoreOf([goal({ teamId: "C" })], TEAMS)).toThrow(RangeError)
  })
})
