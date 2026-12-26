import { describe, expect, it } from "vitest"
import { DEFAULT_GROUP_SETTINGS } from "./group-settings.js"

describe("DEFAULT_GROUP_SETTINGS (RN-010)", () => {
  it("has the initial value of every parameter", () => {
    expect(DEFAULT_GROUP_SETTINGS).toEqual({
      fieldPlayersPerTeam: 4,
      maxTeams: 3,
      sessionDurationMin: 60,
      matchDurationMin: 10,
      changeoverEnabled: false,
      changeoverMin: 2,
      goalkeeperMode: "fixed",
      rotationMode: "two_in_a_row",
      leftoverPolicy: "rotate_loser",
      assistsEnabled: true,
      drawMode: "balanced",
      eloKFactor: 32,
      initialElo: 1200,
      requiresApproval: false,
    })
  })
})
