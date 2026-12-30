import { describe, expect, it } from "vitest"
import { goal, ownGoal } from "./testing/states.ts"
import { findUnvoidedEvent } from "./find-unvoided-event.ts"

describe("findUnvoidedEvent", () => {
  const other = ownGoal({ clientEventId: "other" })

  it("finds the event by its id, with all that the caller keeps in it", () => {
    const stored = { ...goal(), recordedBy: "mila" }
    expect(findUnvoidedEvent([stored], "goal-1")?.recordedBy).toBe("mila")
    expect(findUnvoidedEvent([other, goal()], "goal-1")).toEqual(goal())
  })

  it("does not find an unknown nor a voided one", () => {
    expect(findUnvoidedEvent([other], "goal-1")).toBeUndefined()
    expect(
      findUnvoidedEvent([goal({ isVoided: true })], "goal-1")
    ).toBeUndefined()
  })
})
