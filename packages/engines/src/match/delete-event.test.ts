import { describe, expect, it } from "vitest"
import { deleteEvent } from "./correct-event.ts"
import {
  goal,
  ownGoal,
  refusedAs,
  stateOf,
  stateWith,
} from "./testing/states.ts"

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
