import { describe, expect, it } from "vitest"
import type { Setup } from "./ports/setup-store.js"
import { isSameSetup } from "./same-setup.js"

const SIDE_A = { slot: { side: "a" }, playerId: "keeper" } as const
const WAITING = {
  slot: { teamId: "team_3" },
  playerId: "forward",
  replacementId: "queued",
} as const
const SAVED: Setup = {
  firstMatch: { teamAId: "team_1", teamBId: "team_2" },
  goalkeepers: [SIDE_A, WAITING],
}

describe("isSameSetup", () => {
  it("does not mind the order of the goalkeepers", () => {
    const setup = { ...SAVED, goalkeepers: [WAITING, SIDE_A] }

    expect(isSameSetup(SAVED, setup)).toBe(true)
  })

  it.each<[string, Partial<Setup>]>([
    ["sides", { firstMatch: { teamAId: "team_2", teamBId: "team_1" } }],
    ["team B", { firstMatch: { teamAId: "team_1", teamBId: "team_3" } }],
    ["number of goalkeepers", { goalkeepers: [SIDE_A] }],
    [
      "side of a goalkeeper",
      { goalkeepers: [{ ...SIDE_A, slot: { side: "b" } }, WAITING] },
    ],
    [
      "team of a goalkeeper",
      { goalkeepers: [SIDE_A, { ...WAITING, slot: { teamId: "team_2" } }] },
    ],
    [
      "goalkeeper of a side to a team",
      { goalkeepers: [{ ...SIDE_A, slot: { teamId: "a" } }, WAITING] },
    ],
    [
      "player in the goal",
      { goalkeepers: [{ ...SIDE_A, playerId: "other" }, WAITING] },
    ],
    [
      "player who enters the line",
      { goalkeepers: [SIDE_A, { ...WAITING, replacementId: "other" }] },
    ],
  ])("sees another %s", (_what, change) => {
    expect(isSameSetup(SAVED, { ...SAVED, ...change })).toBe(false)
  })
})
