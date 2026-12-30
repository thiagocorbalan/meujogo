import { describe, expect, it } from "vitest"
import { assignGoalkeepers } from "./assign-goalkeepers.ts"
import { goalkeeperFallbacks } from "./goalkeeper-fallbacks.ts"
import {
  EVERYONE,
  FIELD,
  KEEPERS,
  MATCH,
  QUEUE,
  THREE_TEAMS,
  WAITING,
} from "./testing/night.ts"
import type { GoalkeeperRequest } from "./types.ts"

const SIDE_A = { side: "a" } as const
const SIDE_B = { side: "b" } as const

describe("goalkeeperFallbacks", () => {
  it.each([
    { slot: SIDE_A, fieldPlayers: ["red1", "red2"] },
    { slot: SIDE_B, fieldPlayers: ["blue1", "blue2"] },
    { slot: { teamId: "red" }, fieldPlayers: ["red1", "red2"] },
    { slot: { teamId: "blue" }, fieldPlayers: ["blue1", "blue2"] },
  ])(
    "RN-053: $slot can call a waiting team, or swap with the own line",
    ({ slot, fieldPlayers }) => {
      expect(
        goalkeeperFallbacks({
          slot,
          match: MATCH,
          players: EVERYONE,
          assignments: [],
        })
      ).toEqual({
        guests: ["green1", "green2"],
        fieldPlayers,
        replacements: ["green1", "green2", "queue1", "queue2"],
      })
    }
  )

  it("RN-053: with 2 teams there is no guest, and the queue allows the swap", () => {
    expect(
      goalkeeperFallbacks({
        slot: SIDE_A,
        match: MATCH,
        players: [...KEEPERS, ...FIELD, ...QUEUE],
        assignments: [],
      })
    ).toEqual({
      guests: [],
      fieldPlayers: ["red1", "red2"],
      replacements: ["queue1", "queue2"],
    })
  })

  it("RN-053: with 2 teams and no queue there is nothing to offer", () => {
    expect(
      goalkeeperFallbacks({
        slot: SIDE_A,
        match: MATCH,
        players: [...KEEPERS, ...FIELD],
        assignments: [],
      })
    ).toEqual({ guests: [], fieldPlayers: [], replacements: [] })
  })

  it("RN-053: a team that is not playing needs nobody improvised", () => {
    expect(
      goalkeeperFallbacks({
        slot: { teamId: "green" },
        match: MATCH,
        players: EVERYONE,
        assignments: [],
      })
    ).toEqual({ guests: [], fieldPlayers: [], replacements: [] })
  })

  it("RN-053: leaves out who already has a place in another slot", () => {
    expect(
      goalkeeperFallbacks({
        slot: SIDE_A,
        match: MATCH,
        players: [...FIELD, ...WAITING, ...QUEUE],
        assignments: [
          {
            slot: SIDE_B,
            playerId: "blue1",
            replacementId: "green1",
            isImprovised: true,
          },
        ],
      })
    ).toEqual({
      guests: ["green2"],
      fieldPlayers: ["red1", "red2"],
      replacements: ["green2", "queue1", "queue2"],
    })
  })

  it("RN-053: every option offered is accepted by the assignment", () => {
    const { guests, fieldPlayers, replacements } = goalkeeperFallbacks({
      slot: SIDE_A,
      match: MATCH,
      players: EVERYONE,
      assignments: [],
    })
    const offered: GoalkeeperRequest[] = [
      ...guests.map((playerId) => ({ slot: SIDE_A, playerId })),
      ...fieldPlayers.flatMap((playerId) =>
        replacements.map((replacementId) => ({
          slot: SIDE_A,
          playerId,
          replacementId,
        }))
      ),
    ]
    expect(offered).toHaveLength(10)
    for (const request of offered) {
      expect(
        assignGoalkeepers({
          mode: "fixed",
          teamIds: THREE_TEAMS,
          match: MATCH,
          players: EVERYONE,
          requests: [request],
          firstMatchStarted: false,
        })
      ).toMatchObject({ accepted: true })
    }
  })

  it("RN-053: rejects a slot that already has a goalkeeper", () => {
    expect(() =>
      goalkeeperFallbacks({
        slot: SIDE_A,
        match: MATCH,
        players: EVERYONE,
        assignments: [
          { slot: SIDE_A, playerId: "keeper1", isImprovised: false },
        ],
      })
    ).toThrow(RangeError)
  })
})
