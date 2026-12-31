import { describe, expect, it } from "vitest"
import { originOf } from "./squad.ts"
import { SQUAD, TEAMS } from "./testing/states.ts"

describe("originOf", () => {
  it.each([
    ["gil", { from: "queue" }],
    ["eva", { from: "team", teamId: "C" }],
    ["ivo", { from: "group" }],
    ["kim", { from: "goalkeepers" }],
  ])("tells where %s enters from", (playerId, origin) => {
    expect(originOf(SQUAD, playerId, TEAMS)).toEqual(origin)
  })

  it.each([
    ["is injured", "leo"],
    ["does not come", "mel"],
    ["left the group", "nina"],
    ["is not in the squad", "nobody"],
    ["is of a team that plays", "ana"],
    ["is a goalkeeper who did not confirm", "kaua"],
  ])("has none for who %s", (_why, playerId) => {
    expect(originOf(SQUAD, playerId, TEAMS)).toBeNull()
  })

  it("has none for the goalkeeper of a team that waits", () => {
    const squad = { ...SQUAD, reservedGoalkeeperIds: ["kim"] }
    expect(originOf(squad, "kim", TEAMS)).toBeNull()
  })

  it("takes a goalkeeper as anybody else in a session without goalkeepers", () => {
    const squad = { ...SQUAD, goalkeeperMode: "none" } as const
    expect(originOf(squad, "kaua", TEAMS)).toEqual({ from: "group" })
  })

  it("has every team as an origin between two matches", () => {
    expect(originOf(SQUAD, "ana", null)).toEqual({ from: "team", teamId: "A" })
  })
})
