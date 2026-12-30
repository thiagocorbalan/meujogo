import { describe, expect, it } from "vitest"
import { goal, ownGoal } from "./testing/states.ts"
import { validEvent } from "./valid-event.ts"

describe("validEvent", () => {
  const other = ownGoal({ clientEventId: "other" })

  it("finds the event by its id, with all that the caller keeps in it", () => {
    const stored = { ...goal(), recordedBy: "mila" }
    expect(validEvent([stored], "goal-1")?.recordedBy).toBe("mila")
    expect(validEvent([other, goal()], "goal-1")).toEqual(goal())
  })

  it("does not find an unknown nor a voided one", () => {
    expect(validEvent([other], "goal-1")).toBeUndefined()
    expect(validEvent([goal({ isVoided: true })], "goal-1")).toBeUndefined()
  })
})
