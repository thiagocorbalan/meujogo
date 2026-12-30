import { describe, expect, it } from "vitest"
import { applyLeftoverRotation } from "./apply-leftover-rotation.ts"
import type { ApplyLeftoverRotationInput } from "./apply-leftover-rotation.ts"

function apply(overrides: Partial<ApplyLeftoverRotationInput> = {}) {
  return applyLeftoverRotation({
    rotation: {
      status: "ready",
      teamId: "B",
      enteringPlayerIds: ["q1", "q2"],
      leavingCount: 2,
      stillQueuedPlayerIds: ["q3"],
    },
    teamPlayerIds: ["b1", "b2", "b3"],
    leavingPlayerIds: ["b3", "b1"],
    ...overrides,
  })
}

describe("applyLeftoverRotation", () => {
  it("RN-095 RN-096: pairs who enters with who leaves, who goes behind the rest of the queue", () => {
    expect(apply()).toEqual({
      accepted: true,
      moves: [
        { teamId: "B", playerInId: "q1", playerOutId: "b3" },
        { teamId: "B", playerInId: "q2", playerOutId: "b1" },
      ],
      queue: ["q3", "b3", "b1"],
    })
  })

  it.each([
    ["too few", ["b1"]],
    ["too many", ["b1", "b2", "b3"]],
    ["none", []],
    ["the same player twice", ["b1", "b1"]],
  ])("RN-095: refuses %s leaving", (_, leavingPlayerIds) => {
    expect(apply({ leavingPlayerIds })).toEqual({
      accepted: false,
      refusal: "wrong_leaving_count",
    })
  })

  it.each(["r1", "q1", "q3"])(
    "RN-095: refuses %s, who is not in the team that receives the queue",
    (outsider) => {
      expect(apply({ leavingPlayerIds: ["b1", outsider] })).toEqual({
        accepted: false,
        refusal: "not_in_team",
      })
    }
  )

  it("RN-095: refuses while the team that receives the queue is missing", () => {
    expect(apply({ rotation: { status: "queue_team_missing" } })).toEqual({
      accepted: false,
      refusal: "queue_team_missing",
    })
  })
})
