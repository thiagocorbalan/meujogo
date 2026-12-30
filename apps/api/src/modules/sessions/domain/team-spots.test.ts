import { describe, expect, it } from "vitest"
import type { DomainError } from "../../../kernel/domain-error.js"
import {
  canTakeSpot,
  requirePromotion,
  teamsWithOpenSpot,
} from "./team-spots.js"

const FULL = { id: "yellow", size: 4 }
const SHORT = { id: "blue", size: 3 }
const LONG = { id: "red", size: 5 }

const WAITING = {
  answer: "queued",
  registration: "active",
  position: "outfield",
} as const

const rule = { fieldPlayersPerTeam: 4, teamIdsOnField: [] as string[] }

describe("teamsWithOpenSpot", () => {
  it("finds the teams below the size, and a 5 against 4 has none (RN-095)", () => {
    expect(teamsWithOpenSpot([FULL, SHORT, LONG], rule)).toEqual([SHORT])
    expect(teamsWithOpenSpot([FULL, LONG], rule)).toEqual([])
  })

  it("leaves out who is on the field", () => {
    expect(
      teamsWithOpenSpot([SHORT, { id: "green", size: 1 }], {
        ...rule,
        teamIdsOnField: ["blue"],
      })
    ).toEqual([{ id: "green", size: 1 }])
  })
})

describe("requirePromotion (RN-035)", () => {
  const promote = (change: Partial<Parameters<typeof requirePromotion>[0]>) => {
    try {
      requirePromotion({
        sessionStatus: "drawn",
        player: WAITING,
        goalkeeperMode: "fixed",
        team: SHORT,
        ...rule,
        ...change,
      })
      return "allowed"
    } catch (error) {
      return (error as DomainError).code
    }
  }

  it.each([
    ["preparing", "invalid_transition"],
    ["drawn", "allowed"],
    ["in_progress", "allowed"],
    ["closed", "invalid_transition"],
    ["canceled", "invalid_transition"],
    ["voided", "invalid_transition"],
  ] as const)("in a %s session: %s", (sessionStatus, expected) => {
    expect(promote({ sessionStatus })).toBe(expected)
  })

  it.each([null, "confirmed", "injured", "declined"] as const)(
    "refuses who is %s",
    (answer) => {
      expect(promote({ player: { ...WAITING, answer } })).toBe(
        "invalid_transition"
      )
    }
  )

  it.each(["injured", "inactive"] as const)(
    "refuses who is queued but %s",
    (registration) => {
      expect(promote({ player: { ...WAITING, registration } })).toBe(
        "invalid_transition"
      )
    }
  )

  it.each([FULL, LONG])("refuses a team without a spot: %j", (team) => {
    expect(promote({ team })).toBe("no_open_spot")
  })

  it("refuses a team that is on the field, even with a spot", () => {
    const sessionStatus = "in_progress"

    expect(promote({ sessionStatus, teamIdsOnField: ["blue"] })).toBe(
      "invalid_transition"
    )
    expect(promote({ sessionStatus, teamIdsOnField: ["red"] })).toBe("allowed")
  })

  it.each([
    ["fixed", "invalid_transition"],
    ["per_team", "invalid_transition"],
    ["none", "allowed"],
  ] as const)(
    "a goalkeeper who is queued, with the strategy %s: %s",
    (goalkeeperMode, expected) => {
      const player = { ...WAITING, position: "goalkeeper" } as const

      expect(canTakeSpot(player, { goalkeeperMode })).toBe(
        expected === "allowed"
      )
      expect(promote({ player, goalkeeperMode })).toBe(expected)
    }
  )
})
