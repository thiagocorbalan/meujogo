import { describe, expect, it } from "vitest"
import { stayAt } from "./stays.ts"
import { stay } from "./testing/states.ts"

describe("stayAt", () => {
  const inTheLine = stay("ana", "A", { leftAtS: 60 })
  const inGoal = stay("ana", "A", { role: "goalkeeper", enteredAtS: 60 })
  const guest = stay("bia", "A", { enteredAtS: 30, leftAtS: 90 })

  it.each([
    ["ana", 0, inTheLine],
    ["ana", 60, inGoal],
    ["bia", 29, undefined],
    ["bia", 30, guest],
    ["bia", 90, guest],
    ["bia", 91, undefined],
    ["nobody", 0, undefined],
  ])("tells where %s is at %i", (playerId, second, expected) => {
    // Whatever the order in which they come.
    expect(stayAt([guest, inGoal, inTheLine], playerId, second)).toBe(expected)
  })

  it("tells the last place of each one when the second is not known", () => {
    expect(stayAt([inGoal, inTheLine], "ana", null)).toBe(inGoal)
  })

  it("prefers who is still there to who left in the same second", () => {
    const left = stay("ana", "A", { enteredAtS: 60, leftAtS: 60 })
    expect(stayAt([inGoal, left], "ana", 60)).toBe(inGoal)
  })
})
