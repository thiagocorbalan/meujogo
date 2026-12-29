import { describe, expect, it } from "vitest"
import { NEW_PLAYER_DEFAULTS } from "./new-player.js"

describe("NEW_PLAYER_DEFAULTS (RN-151, RN-215)", () => {
  it("is an active regular outfield player, average and not rated yet", () => {
    expect(NEW_PLAYER_DEFAULTS).toEqual({
      nickname: null,
      position: "outfield",
      type: "regular",
      status: "active",
      skill: "medium",
      fieldPosition: "midfield",
      pace: "medium",
      attributesRatedAt: null,
    })
  })
})
