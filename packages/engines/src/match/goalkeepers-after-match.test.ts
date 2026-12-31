import { describe, expect, it } from "vitest"
import type { SessionPlayer } from "../goalkeepers/types.ts"
import {
  goalkeepersAfterMatch,
  type GoalkeepersAfterMatchInput,
} from "./goalkeepers-after-match.ts"
import { TEAMS, goalkeeperChange, stay } from "./testing/states.ts"

const [SIDE_A, SIDE_B] = [{ side: "a" }, { side: "b" }] as const

const inGoal = (
  playerId: string,
  teamId: string,
  enteredAtS = 0,
  leftAtS: number | null = null
) => stay(playerId, teamId, { role: "goalkeeper", enteredAtS, leftAtS })

const available = (...ids: string[]): SessionPlayer[] =>
  ids.map((id) => ({ id, situation: "available_goalkeeper" }))

/** Kai, Keo and Kim are goalkeepers. Ana is of the line, and Kai and Keo were chosen. */
const after = (
  stays: GoalkeepersAfterMatchInput["stays"],
  change: Partial<GoalkeepersAfterMatchInput> = {}
) =>
  goalkeepersAfterMatch({
    mode: "fixed",
    match: TEAMS,
    chosen: [
      { slot: SIDE_A, playerId: "kai" },
      { slot: SIDE_B, playerId: "keo" },
    ],
    players: [
      ...available("kai", "keo", "kim"),
      { id: "ana", situation: "waiting_team" },
    ],
    stays,
    eventsBefore: [],
    ...change,
  })

describe("goalkeepersAfterMatch", () => {
  it("keeps in each goal who ended the match there", () => {
    const stays = [
      inGoal("kai", "A", 0, 60),
      inGoal("keo", "B"),
      inGoal("kim", "A", 60),
      stay("ana", "A"),
    ]
    expect(after(stays)).toEqual([
      { slot: SIDE_A, playerId: "kim" },
      { slot: SIDE_B, playerId: "keo" },
    ])
  })

  it("gives the goal of who was improvised back to who left it", () => {
    const stays = [
      inGoal("kai", "A", 0, 60),
      inGoal("keo", "B"),
      inGoal("ana", "A", 60),
    ]
    expect(after(stays)).toEqual([
      { slot: SIDE_A, playerId: "kai" },
      { slot: SIDE_B, playerId: "keo" },
    ])
  })

  it("goes back past who cannot be there any more", () => {
    const stays = [
      inGoal("kai", "A", 0, 60),
      inGoal("kim", "A", 60, 90),
      inGoal("ana", "A", 90),
    ]
    const players = available("kai")
    expect(after(stays, { players })).toEqual([
      { slot: SIDE_A, playerId: "kai" },
    ])
    expect(after(stays, { players: [] })).toEqual([])
  })

  it("keeps who defended both goals only in the last one", () => {
    const stays = [
      inGoal("kai", "A", 0, 60),
      inGoal("keo", "B", 0, 60),
      inGoal("ana", "A", 60),
      inGoal("kai", "B", 60, 90),
      inGoal("bia", "B", 90),
    ]
    expect(after(stays)).toEqual([{ slot: SIDE_B, playerId: "kai" }])
  })

  it("takes the last one recorded among those of the same second", () => {
    const stays = [
      inGoal("kai", "A", 60, 60),
      inGoal("kim", "A", 60, 60),
      inGoal("ana", "A", 60),
    ]
    expect(after(stays)).toEqual([{ slot: SIDE_A, playerId: "kim" }])
  })

  describe("when who was improvised was already chosen before the match", () => {
    const chose = (
      playerId: string,
      relatedPlayerId: string | null,
      more = {}
    ) =>
      goalkeeperChange({
        ...{ playerId, relatedPlayerId, minuteS: null, isBetweenMatches: true },
        ...more,
      })
    const chosen = [{ slot: SIDE_B, playerId: "keo" }]
    const stays = [inGoal("ana", "A"), inGoal("keo", "B")]
    const goalA = (
      eventsBefore: GoalkeepersAfterMatchInput["eventsBefore"],
      more: Partial<GoalkeepersAfterMatchInput> = {}
    ) =>
      after(stays, { chosen, eventsBefore, ...more }).find(
        ({ slot }) => "side" in slot && slot.side === "a"
      )?.playerId

    it("gives the goal back to the last one who gave it and can be there", () => {
      expect(goalA([chose("ana", "kai")])).toBe("kai")
      expect(goalA([chose("kim", "kai"), chose("ana", "kim")])).toBe("kim")
      expect(goalA([chose("bia", "kai"), chose("ana", "bia")])).toBe("kai")
    })

    it("prefers who defended it in the match", () => {
      const played = [inGoal("kim", "A", 0, 60), inGoal("ana", "A", 60)]
      expect(goalA([chose("kim", "kai")], { stays: played })).toBe("kim")
    })

    it.each([
      ["who is gone", [chose("ana", "kai")], { players: available("keo") }],
      ["who is in the other goal", [chose("ana", "keo")], {}],
      ["nobody, of an empty goal", [chose("ana", null)], {}],
      ["who left the other goal", [chose("ana", "kai", { slot: SIDE_B })], {}],
      ["what was undone", [chose("ana", "kai", { isVoided: true })], {}],
      ["who left in that match", [goalkeeperChange()], {}],
    ])("does not call %s", (_who, eventsBefore, more) => {
      expect(goalA(eventsBefore, more)).toBeUndefined()
    })
  })

  it("leaves the goals of the teams that did not play as they were", () => {
    const [ofA, ofB, ofC] = [{ teamId: "A" }, { teamId: "B" }, { teamId: "C" }]
    const chosen = [
      { slot: ofA, playerId: "kai" },
      { slot: ofB, playerId: "keo" },
      { slot: ofC, playerId: "kim" },
    ]
    const stays = [inGoal("kai", "A"), inGoal("ana", "B")]
    const per = { mode: "per_team", chosen } as const
    expect(after(stays, per)).toEqual([
      { slot: ofC, playerId: "kim" },
      { slot: ofA, playerId: "kai" },
    ])
    const players = available("kai", "keo")
    expect(after(stays, { ...per, players })).toEqual([
      { slot: ofA, playerId: "kai" },
    ])
  })

  it("keeps nobody in a session without goalkeepers", () => {
    expect(after([stay("ana", "A")], { mode: "none", chosen: [] })).toEqual([])
  })
})
