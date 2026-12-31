import { describe, expect, it } from "vitest"
import { applyMatchCommand } from "./apply-match-command.ts"
import type { ChangeGoalkeeperInMatch } from "./change-goalkeeper-in-match.ts"
import { second } from "./testing/clocks.ts"
import {
  SQUAD,
  goalkeeperChange,
  refusedAs,
  stateOf,
  stateWith,
  stay,
} from "./testing/states.ts"
import type { MatchState } from "./types.ts"

const CHANGE: ChangeGoalkeeperInMatch = {
  type: "goalkeeper_change",
  clientEventId: "goalkeeper-1",
  playedS: 60,
  seenPauses: [],
  slot: { side: "a" },
  outPlayerId: "kai",
  inPlayerId: "kim",
  squad: SQUAD,
}

const apply = (
  command: Partial<ChangeGoalkeeperInMatch> = {},
  state: MatchState = stateWith()
) => applyMatchCommand(state, { ...CHANGE, ...command }, second(100))

const onTheField = ({ stays }: MatchState, teamId = "A") =>
  stays
    .filter((one) => one.leftAtS === null && one.teamId === teamId)
    .map(({ playerId, role, enteredAtS }) => [playerId, role, enteredAtS])

describe("changing the goalkeeper in a match", () => {
  it("records who leaves, who enters, the goal and the second", () => {
    const state = stateOf(apply())
    expect(state.events).toEqual([goalkeeperChange()])
    expect(state.stays).toContainEqual(
      stay("kai", "A", { role: "goalkeeper", leftAtS: 60 })
    )
    expect(onTheField(state)).toEqual([
      ["ana", "outfield", 0],
      ["bia", "outfield", 0],
      ["kim", "goalkeeper", 60],
    ])
  })

  it("takes the goal of a team when each one has its own", () => {
    const squad = { ...SQUAD, goalkeeperMode: "per_team" } as const
    const state = stateOf(apply({ squad, slot: { teamId: "A" } }))
    expect(state.events).toEqual([goalkeeperChange({ slot: { teamId: "A" } })])
  })

  it("gives the line to somebody else when a field player goes to the goal", () => {
    const state = stateOf(
      apply({ inPlayerId: "bia", replacementPlayerId: "gil" })
    )
    expect(state.stays.filter(({ playerId }) => playerId === "bia")).toEqual([
      stay("bia", "A", { leftAtS: 60 }),
      stay("bia", "A", { role: "goalkeeper", enteredAtS: 60 }),
    ])
    expect(onTheField(state)).toEqual([
      ["ana", "outfield", 0],
      ["bia", "goalkeeper", 60],
      ["gil", "outfield", 60],
    ])
  })

  it("leaves the team one short without anybody for the line", () => {
    expect(onTheField(stateOf(apply({ inPlayerId: "bia" })))).toHaveLength(2)
  })

  it("lets an improvised goalkeeper go back to the line", () => {
    const improvised = stateOf(apply({ inPlayerId: "bia" }))
    const state = stateOf(
      apply(
        {
          ...{ clientEventId: "goalkeeper-2", playedS: 80 },
          ...{ outPlayerId: "bia", inPlayerId: "ana" },
          replacementPlayerId: "bia",
        },
        improvised
      )
    )
    expect(onTheField(state)).toEqual([
      ["ana", "goalkeeper", 80],
      ["bia", "outfield", 80],
    ])
  })

  describe("when who was improvised leaves the goal", () => {
    /** Bia is in the goal, and the line of the team is only Ana. */
    const improvised = stateOf(apply({ inPlayerId: "bia" }))
    const leave = {
      ...{ clientEventId: "goalkeeper-2", playedS: 80 },
      ...{ outPlayerId: "bia", inPlayerId: "kim" },
      replacementPlayerId: "bia",
    }

    it.each(["kim", "eva"])(
      "goes back to the line that is one short, with %s in the goal",
      (inPlayerId) => {
        const state = stateOf(apply({ ...leave, inPlayerId }, improvised))
        expect(onTheField(state)).toEqual([
          ["ana", "outfield", 0],
          [inPlayerId, "goalkeeper", 80],
          ["bia", "outfield", 80],
        ])
        const undone = applyMatchCommand(
          state,
          { type: "undo", targetId: "goalkeeper-2" },
          second(100)
        )
        expect(stateOf(undone).stays).toEqual(improvised.stays)
      }
    )

    it("only leaves when the line is full", () => {
      const full = stateOf(
        apply({ inPlayerId: "bia", replacementPlayerId: "gil" })
      )
      expect(apply(leave, full)).toEqual(refusedAs("player_not_available"))
      const out = { ...leave, replacementPlayerId: undefined }
      expect(onTheField(stateOf(apply(out, full)))).toHaveLength(3)
    })

    /** Of who started with one more in the line than the size of the teams. */
    it("has a place while the line is smaller than at the start", () => {
      const stays = [
        stay("bia", "A", { role: "goalkeeper" }),
        ...["ana", "gil", "hugo"].map((id) => stay(id, "A")),
      ]
      const full = stateWith({ stays })
      expect(apply(leave, full)).toEqual(refusedAs("player_not_available"))
      const hurt = applyMatchCommand(
        full,
        {
          ...{ type: "injury", clientEventId: "hurt", playedS: 70 },
          ...{ seenPauses: [], outPlayerId: "ana", squad: SQUAD },
        },
        second(100)
      )
      expect(onTheField(stateOf(apply(leave, stateOf(hurt))))).toHaveLength(4)
    })

    it.each([
      ["a goalkeeper", "kai", "kim"],
      ["a guest of another team", "eva", "kai"],
    ])("does not take %s to the line", (_who, outPlayerId, inPlayerId) => {
      const { stays } = stateWith()
      const short = stays
        .filter(({ playerId }) => playerId !== "bia")
        .map((one) =>
          one.playerId === "kai" ? { ...one, playerId: outPlayerId } : one
        )
      const command = {
        ...{ outPlayerId, inPlayerId, replacementPlayerId: outPlayerId },
      }
      expect(apply(command, stateWith({ stays: short }))).toEqual(
        refusedAs("player_not_available")
      )
    })
  })

  it("fills an empty goal", () => {
    const stays = stateWith().stays.filter(({ playerId }) => playerId !== "kai")
    const state = stateOf(
      apply({ outPlayerId: undefined, inPlayerId: "eva" }, stateWith({ stays }))
    )
    expect(state.events).toEqual([
      goalkeeperChange({ playerId: "eva", relatedPlayerId: null }),
    ])
  })

  it("changes nothing when it is repeated", () => {
    const once = stateOf(apply())
    expect(stateOf(apply({}, once))).toBe(once)
  })

  it.each([
    [
      "a second goalkeeper on the side",
      { outPlayerId: undefined },
      "second_goalkeeper",
    ],
    [
      "to take out who is no longer in the goal",
      { outPlayerId: "ana" },
      "second_goalkeeper",
    ],
    [
      "the goalkeeper of the other side",
      { inPlayerId: "keo" },
      "player_not_available",
    ],
    ["somebody of the queue", { inPlayerId: "gil" }, "player_not_available"],
    [
      "the line of the other team",
      { inPlayerId: "caio" },
      "player_not_available",
    ],
    ["who is injured", { inPlayerId: "leo" }, "player_not_available"],
    [
      "the goalkeeper of a team that waits",
      { squad: { ...SQUAD, reservedGoalkeeperIds: ["kim"] } },
      "player_not_available",
    ],
    [
      "a goalkeeper in the line",
      { inPlayerId: "bia", replacementPlayerId: "kai" },
      "player_not_available",
    ],
    ["a goal of another mode", { slot: { teamId: "A" } }, "unknown_slot"],
    [
      "the goal of a team that waits",
      {
        slot: { teamId: "C" },
        squad: { ...SQUAD, goalkeeperMode: "per_team" as const },
      },
      "unknown_slot",
    ],
  ])("refuses %s", (_what, command, refusal) => {
    expect(apply(command)).toEqual(refusedAs(refusal))
  })

  it("refuses any goalkeeper in a session without them", () => {
    const squad = { ...SQUAD, goalkeeperMode: "none" } as const
    const stays = stateWith().stays.filter(({ role }) => role === "outfield")
    expect(
      apply({ squad, outPlayerId: undefined }, stateWith({ stays }))
    ).toEqual(refusedAs("unknown_slot"))
  })
})
