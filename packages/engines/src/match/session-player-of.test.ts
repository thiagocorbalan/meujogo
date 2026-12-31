import { describe, expect, it } from "vitest"
import { sessionPlayerOf } from "./session-player-of.ts"
import { SQUAD, TEAMS, stay } from "./testing/states.ts"
import type { MatchStay } from "./types.ts"

describe("sessionPlayerOf", () => {
  const between = (id: string, squad = SQUAD) =>
    sessionPlayerOf(id, squad, { teams: TEAMS })

  it.each([
    ["ana", { situation: "on_field", teamId: "A" }],
    ["caio", { situation: "on_field", teamId: "B" }],
    ["eva", { situation: "waiting_team" }],
    ["gil", { situation: "queue" }],
    ["kim", { situation: "available_goalkeeper" }],
    ["ivo", { situation: "unavailable" }],
    ["leo", { situation: "unavailable" }],
    ["nina", { situation: "unavailable" }],
    ["nobody", { situation: "unavailable" }],
  ])("before the match, says of %s: %j", (id, expected) => {
    expect(between(id)).toEqual({ id, ...expected })
  })

  it.each(["injured", "inactive"] as const)(
    "does not count on who is of a team and is %s",
    (status) => {
      const players = SQUAD.players.map((player) =>
        ["ana", "eva"].includes(player.playerId)
          ? { ...player, status }
          : player
      )
      const squad = { ...SQUAD, players }
      for (const id of ["ana", "eva"]) {
        expect(between(id, squad)).toEqual({ id, situation: "unavailable" })
      }
    }
  )

  it("has nobody on the field without a match", () => {
    expect(sessionPlayerOf("ana", SQUAD, null)).toEqual({
      ...{ id: "ana", situation: "waiting_team" },
    })
  })

  it("does not count on the goalkeeper of a team that waits", () => {
    const squad = { ...SQUAD, reservedGoalkeeperIds: ["kim"] }
    expect(between("kim", squad).situation).toBe("unavailable")
  })

  describe("in a match being played", () => {
    const during = (id: string, stays: readonly MatchStay[]) =>
      sessionPlayerOf(id, SQUAD, { teams: TEAMS, stays })

    it("goes by who is on the field, and for which team", () => {
      const stays = [stay("ana", "A", { leftAtS: 60 }), stay("eva", "A")]
      expect(during("eva", stays)).toEqual({
        ...{ id: "eva", situation: "on_field", teamId: "A" },
      })
      expect(during("ana", stays)).toEqual({
        ...{ id: "ana", situation: "off_field", teamId: "A" },
      })
    })

    it("frees the goalkeeper for the other goal, and not who is of the team", () => {
      const role = "goalkeeper"
      const stays = [stay("kai", "A", { role }), stay("caio", "B", { role })]
      expect(during("kai", stays).situation).toBe("available_goalkeeper")
      expect(during("caio", stays).situation).toBe("on_field")
    })
  })
})
