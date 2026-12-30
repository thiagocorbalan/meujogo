import { describe, expect, it } from "vitest"
import { addLateGoal } from "./add-late-goal.ts"
import { scoreOf } from "./score-of.ts"
import { clockWith, second } from "./testing/clocks.ts"
import {
  goal,
  ownGoal,
  refusedAs,
  stateOf,
  stateWith,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const NEW_ID = { clientEventId: "goal-2" }
const GOAL = {
  ...NEW_ID,
  type: "goal",
  playerId: "ana",
  isPenalty: false,
  assistPlayerId: null,
} as const
const OWN_GOAL = { ...NEW_ID, type: "own_goal", playerId: "ana" } as const

describe("adding a goal that was forgotten", () => {
  const ended = { ...clockWith([]), endedAt: second(500) }
  const add = (
    state: MatchState,
    late: Parameters<typeof addLateGoal>[1],
    elapsed = 900
  ) => addLateGoal(state, late, second(elapsed))

  it("records it, in a running match and in one that ended", () => {
    for (const clock of [clockWith([]), ended]) {
      const state = stateOf(
        add(stateWith({ clock }), {
          ...GOAL,
          assistPlayerId: "bia",
          minuteS: 500,
        })
      )
      expect(state.events).toEqual([
        goal({ ...NEW_ID, minuteS: 500, relatedPlayerId: "bia" }),
      ])
    }
  })

  it("leaves the minute empty when nobody knows it", () => {
    const state = stateOf(
      add(stateWith({ clock: ended }), { ...OWN_GOAL, minuteS: null })
    )
    expect(state.events).toEqual([ownGoal({ ...NEW_ID, minuteS: null })])
    expect(scoreOf(state.events, state.teams)).toEqual({ a: 0, b: 1 })
  })

  it.each([501, -1, 1.5])("refuses the second %s of 500 played", (minuteS) => {
    expect(add(stateWith({ clock: ended }), { ...GOAL, minuteS })).toEqual(
      refusedAs("impossible_minute")
    )
  })

  it("asks for who was there, as any other goal", () => {
    const state = stateWith({ clock: ended })
    expect(add(state, { ...GOAL, playerId: "nobody", minuteS: null })).toEqual(
      refusedAs("player_not_on_field")
    )
    expect(
      add(state, { ...GOAL, assistPlayerId: "caio", minuteS: null })
    ).toEqual(refusedAs("assist_not_allowed"))
  })

  it("changes nothing when repeated, even if voided since then", () => {
    for (const isVoided of [false, true]) {
      const state = stateWith({ events: [goal({ ...NEW_ID, isVoided })] })
      expect(stateOf(add(state, { ...GOAL, minuteS: 9_999 }))).toBe(state)
    }
  })
})
