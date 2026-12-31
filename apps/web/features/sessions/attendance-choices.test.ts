import type { AttendancePlayer, AttendanceStatus, GameSessionStatus, SessionConfig } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { attendancePlayerOf, sessionOf } from "./test-support"
import { expectedStatus, isGoalkeeper, joinsQueue, statusChoices } from "./attendance-choices"

const gameOf = (status: GameSessionStatus, goalkeeperMode: SessionConfig["goalkeeperMode"] = "per_team") =>
  sessionOf({ status, config: { ...sessionOf().config, goalkeeperMode } })
const outfield = (fields: Partial<AttendancePlayer> = {}) => attendancePlayerOf(fields)
const goalkeeper = (fields: Partial<AttendancePlayer> = {}) => attendancePlayerOf({ position: "goalkeeper", ...fields })
const TEAM = "44444444-4444-4444-8444-000000000001"

describe("what the operator can choose", () => {
  test.each([
    ["preparing", null, ["confirmed", "injured", "declined"]],
    ["preparing", "confirmed", ["queued", "injured", "declined"]],
    ["preparing", "queued", ["confirmed", "injured", "declined"]],
    ["preparing", "injured", ["confirmed"]],
    ["preparing", "declined", ["confirmed", "injured"]],
    ["drawn", null, ["confirmed", "injured", "declined"]],
    ["drawn", "confirmed", ["queued", "injured", "declined"]],
    ["drawn", "queued", ["injured", "declined"]],
    ["drawn", "injured", ["confirmed"]],
    ["drawn", "declined", ["confirmed", "injured"]],
    ["in_progress", null, ["confirmed"]],
    ["in_progress", "confirmed", ["queued", "declined"]],
    ["in_progress", "queued", ["injured", "declined"]],
    ["in_progress", "injured", ["confirmed"]],
    ["in_progress", "declined", ["confirmed"]],
    ["closed", "confirmed", []],
    ["canceled", null, []],
    ["voided", "queued", []],
  ] as [GameSessionStatus, AttendanceStatus | null, AttendanceStatus[]][])(
    "in a game that is %s, for who is %s: %j",
    (game, status, choices) => {
      expect(statusChoices(outfield({ status }), gameOf(game))).toEqual(choices)
    }
  )

  test("a goalkeeper has no queue, unless nobody is fixed in the goal", () => {
    const player = goalkeeper({ status: "confirmed" })

    expect(statusChoices(player, gameOf("preparing"))).toEqual(["injured", "declined"])
    expect(statusChoices(player, gameOf("preparing", "none"))).toEqual(["queued", "injured", "declined"])
  })

  test("who is in a team leaves it before the game starts, and not after", () => {
    const player = outfield({ status: "confirmed", teamId: TEAM })

    expect(statusChoices(player, gameOf("drawn"))).toEqual(["queued", "injured", "declined"])
    expect(statusChoices(player, gameOf("in_progress"))).toEqual([])
  })
})

test.each([
  ["a goalkeeper without a team", goalkeeper({ status: "confirmed" })],
  ["who came in from the queue", outfield({ status: "queued" })],
])("%s neither gives up nor is injured here while they play", (_, player) => {
  const game = gameOf("in_progress")

  expect(statusChoices(player, game, true)).toEqual([])
  expect(statusChoices(player, game, false)).toContain("declined")
})

describe("where confirming leads", () => {
  test.each([
    ["preparing", outfield(), "per_team", false],
    ["drawn", outfield(), "per_team", true],
    ["in_progress", outfield(), "fixed", true],
    ["drawn", goalkeeper(), "fixed", false],
    ["drawn", goalkeeper(), "none", true],
  ] as const)("in a game that is %s, %o with %s in the goal: to the queue %s", (game, player, mode, isQueued) => {
    expect(joinsQueue(player, gameOf(game, mode))).toBe(isQueued)
  })

  test("only plays in the goal when the game has goalkeepers", () => {
    expect(isGoalkeeper(goalkeeper(), gameOf("preparing", "none"))).toBe(false)
    expect(isGoalkeeper(goalkeeper(), gameOf("preparing", "fixed"))).toBe(true)
    expect(isGoalkeeper(outfield(), gameOf("preparing", "fixed"))).toBe(false)
  })
})

describe("what a change shows before the API answers", () => {
  test.each([
    [null, { answer: "going" }, "preparing", "confirmed"],
    [null, { answer: "going" }, "drawn", "queued"],
    ["confirmed", { answer: "not_going" }, "preparing", "declined"],
    ["confirmed", { answer: "injured" }, "drawn", "injured"],
    ["injured", { answer: "recovered" }, "preparing", "confirmed"],
    ["injured", { answer: "recovered" }, "drawn", "queued"],
    ["declined", { answer: "recovered" }, "preparing", "declined"],
    [null, { status: "confirmed" }, "in_progress", "queued"],
    ["confirmed", { status: "declined" }, "drawn", "declined"],
    ["queued", { teamId: TEAM }, "drawn", "confirmed"],
  ] as const)("who is %s, with %o in a game that is %s: %s", (status, change, game, expected) => {
    expect(expectedStatus(outfield({ status }), change, gameOf(game))).toBe(expected)
  })
})
