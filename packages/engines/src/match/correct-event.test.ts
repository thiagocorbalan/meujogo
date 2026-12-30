import { describe, expect, it } from "vitest"
import { addLateGoal } from "./add-late-goal.ts"
import { correctEvent, deleteEvent } from "./correct-event.ts"
import type { NewEvent } from "./new-event.ts"
import { scoreOf } from "./score-of.ts"
import { PAUSE_1, clockWith, pause, second } from "./testing/clocks.ts"
import {
  goal,
  missedPenalty,
  ownGoal,
  refusedAs,
  stateOf,
  stateWith,
  stay,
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
const PENALTY = {
  ...NEW_ID,
  type: "missed_penalty",
  playerId: "ana",
  result: "saved",
} as const

const withGoal = (change = {}) => stateWith({ events: [goal(change)] })
const correct = (state: MatchState, corrected: NewEvent) =>
  correctEvent(state, { eventId: "goal-1", corrected }, second(600))
const scoreIn = ({ events, teams }: MatchState) => scoreOf(events, teams)

describe("correcting an event", () => {
  it("voids the old one and records the corrected one in the same minute", () => {
    const state = stateWith({ events: [goal(), ownGoal()] })
    const corrected = stateOf(
      correct(state, { ...GOAL, playerId: "bia", assistPlayerId: "ana" })
    )
    expect(corrected.events).toEqual([
      goal({ isVoided: true }),
      ownGoal(),
      goal({ ...NEW_ID, playerId: "bia", relatedPlayerId: "ana" }),
    ])
  })

  it("moves the goal to the other side of the score with the author or the type", () => {
    expect(scoreIn(withGoal())).toEqual({ a: 1, b: 0 })
    for (const corrected of [{ ...GOAL, playerId: "caio" }, OWN_GOAL]) {
      expect(scoreIn(stateOf(correct(withGoal(), corrected)))).toEqual({
        a: 0,
        b: 1,
      })
    }
    expect(scoreIn(stateOf(correct(withGoal(), PENALTY)))).toEqual({
      a: 0,
      b: 0,
    })
  })

  it.each([
    ["goal", goal(), GOAL],
    [
      "assisted goal",
      goal({ relatedPlayerId: "bia" }),
      { ...GOAL, assistPlayerId: "bia" },
    ],
    ["own goal", ownGoal({ clientEventId: "goal-1" }), OWN_GOAL],
    [
      "missed penalty",
      missedPenalty({ clientEventId: "goal-1", result: "saved" }),
      PENALTY,
    ],
  ])("creates nothing when the %s stays as it is", (_what, event, same) => {
    const state = stateWith({ events: [event] })
    expect(stateOf(correct(state, same))).toBe(state)
  })

  it.each([
    ["the author", { ...GOAL, playerId: "bia" }],
    ["the assist", { ...GOAL, assistPlayerId: "bia" }],
    ["the penalty", { ...GOAL, isPenalty: true }],
  ])("creates another one when only %s changes", (_what, corrected) => {
    expect(stateOf(correct(withGoal(), corrected)).events).toHaveLength(2)
  })

  it("credits a saved penalty to the goalkeeper of the other team in that minute", () => {
    const { stays } = stateWith()
    const state = stateWith({
      events: [goal()],
      stays: [
        ...stays.filter(({ playerId }) => playerId !== "keo"),
        stay("keo", "B", { role: "goalkeeper", leftAtS: 90 }),
        stay("new", "B", { role: "goalkeeper", enteredAtS: 91 }),
      ],
    })
    const savedIn = (minuteS: number | null) =>
      stateOf(
        correct({ ...state, events: [goal({ minuteS })] }, PENALTY)
      ).events.at(-1)?.relatedPlayerId
    expect([savedIn(60), savedIn(120), savedIn(null)]).toEqual([
      "keo",
      "new",
      "new",
    ])
  })

  it("asks for an author who was there in that minute or, without one, at any time", () => {
    const stays = [
      stay("ana", "A"),
      stay("early", "A", { leftAtS: 59 }),
      stay("late", "B", { enteredAtS: 61 }),
    ]
    for (const playerId of ["early", "late"]) {
      const corrected = { ...GOAL, playerId }
      expect(
        correct(stateWith({ stays, events: [goal()] }), corrected)
      ).toEqual(refusedAs("player_not_on_field"))
      const withoutMinute = stateWith({
        stays,
        events: [goal({ minuteS: null })],
      })
      expect(
        stateOf(correct(withoutMinute, corrected)).events.at(-1)
      ).toMatchObject({ playerId, minuteS: null })
    }
    expect(correct(withGoal(), { ...GOAL, playerId: "nobody" })).toEqual(
      refusedAs("player_not_on_field")
    )
  })

  it.each([
    [{ ...GOAL, isPenalty: true, assistPlayerId: "bia" }, {}],
    [{ ...GOAL, assistPlayerId: "ana" }, {}],
    [{ ...GOAL, assistPlayerId: "caio" }, {}],
    [{ ...GOAL, assistPlayerId: "bia" }, { assistsEnabled: false }],
  ])("refuses the assist of %j", (corrected, change) => {
    const state = stateWith({ events: [goal()], ...change })
    expect(correct(state, corrected)).toEqual(refusedAs("assist_not_allowed"))
  })

  describe("when it does not say the assist", () => {
    const untouched = { ...OWN_GOAL, type: "goal", isPenalty: false } as const
    const assisted = withGoal({ relatedPlayerId: "bia" })

    it("keeps the one that the goal has, or none", () => {
      const corrected = { ...untouched, playerId: "kai" }
      const assistAfter = (state: MatchState) =>
        stateOf(correct(state, corrected)).events.at(-1)?.relatedPlayerId
      expect(assistAfter(assisted)).toBe("bia")
      expect(assistAfter(withGoal())).toBeNull()
    })

    it("creates nothing when the rest stays as it is", () => {
      expect(stateOf(correct(assisted, untouched))).toBe(assisted)
    })

    it.each([
      ["who assisted is now the author", { playerId: "bia" }],
      ["the author is now an opponent", { playerId: "caio" }],
      ["the goal is now of a penalty", { isPenalty: true }],
    ])("is refused when %s", (_when, change) => {
      expect(correct(assisted, { ...untouched, ...change })).toEqual(
        refusedAs("assist_not_allowed")
      )
    })

    it("does not take the goalkeeper of a saved penalty for who assisted", () => {
      const saved = missedPenalty({
        ...{ clientEventId: "goal-1", result: "saved" },
        relatedPlayerId: "keo",
      })
      const state = stateWith({ events: [saved] })
      expect(stateOf(correct(state, untouched)).events.at(-1)).toMatchObject({
        type: "goal",
        relatedPlayerId: null,
      })
    })
  })

  it("takes the assist away when asked to, or when the type has none", () => {
    const assisted = withGoal({ relatedPlayerId: "bia" })
    for (const corrected of [GOAL, OWN_GOAL]) {
      expect(
        stateOf(correct(assisted, corrected)).events.at(-1)?.relatedPlayerId
      ).toBeNull()
    }
  })

  it("finds who was there when a late pause left the event after the played time", () => {
    const left = { leftAtS: 60 }
    const state = stateWith({
      events: [goal({ minuteS: 300 })],
      clock: { ...clockWith([pause(PAUSE_1, 60, 400)]), endedAt: second(400) },
      stays: [stay("ana", "A", left), stay("bia", "A", left)],
    })
    expect(
      stateOf(correct(state, { ...GOAL, playerId: "bia" })).events.at(-1)
    ).toMatchObject({ playerId: "bia", minuteS: 300 })
  })

  it("does not know an event that is not there, nor a voided one", () => {
    for (const state of [stateWith(), withGoal({ isVoided: true })]) {
      expect(correct(state, OWN_GOAL)).toEqual(refusedAs("unknown_event"))
    }
  })

  it("refuses the id of an event that the match already has, voided or not", () => {
    for (const isVoided of [false, true]) {
      const state = stateWith({
        events: [goal(), ownGoal({ ...NEW_ID, isVoided })],
      })
      expect(correct(state, GOAL)).toEqual(refusedAs("event_id_taken"))
    }
  })

  it("takes away what could be undone only when it was that event", () => {
    const undoableAfter = (undoableEventId: string) =>
      stateOf(
        correct(
          stateWith({ events: [goal(), ownGoal()], undoableEventId }),
          OWN_GOAL
        )
      ).undoableEventId
    expect(undoableAfter("goal-1")).toBeNull()
    expect(undoableAfter("own-goal-1")).toBe("own-goal-1")
  })
})

describe("deleting an event", () => {
  it("voids any event, once", () => {
    const state = stateWith({ events: [goal(), ownGoal()] })
    const deleted = stateOf(deleteEvent(state, "goal-1"))
    expect(deleted.events).toEqual([goal({ isVoided: true }), ownGoal()])
    expect(stateOf(deleteEvent(deleted, "goal-1"))).toBe(deleted)
  })

  it("does not know an event that nobody recorded", () => {
    expect(deleteEvent(stateWith(), "goal-1")).toEqual(
      refusedAs("unknown_event")
    )
  })
})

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
    expect(scoreIn(state)).toEqual({ a: 0, b: 1 })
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
