import { describe, expect, it } from "vitest"
import { DEFAULT_GROUP_SETTINGS, requireVestPerTeam } from "./group-settings.js"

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

describe("requireVestPerTeam (RN-014)", () => {
  it.each([
    [1, 2, "A quadra padrão tem 1 cor de colete. Para 2 times, precisa de 2."],
    [
      3,
      4,
      "A quadra padrão tem 3 cores de colete. Para 4 times, precisa de 4.",
    ],
  ])("tells the %i colors against the %i teams", (colors, teams, text) => {
    const vestSet = Array.from({ length: colors }, () => ({ isDefault: true }))

    expect(() => requireVestPerTeam({ vestSet }, teams)).toThrow(
      expect.objectContaining({ details: { fields: { maxTeams: [text] } } })
    )
  })
})
