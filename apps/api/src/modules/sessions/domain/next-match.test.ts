import { describe, expect, it } from "vitest"
import type { MatchStatus, MatchSummary } from "./match.js"
import {
  requireLastMatch,
  requireRotationDone,
  requireSeenEntering,
  stepOfRotation,
  stepWithoutNextMatch,
} from "./next-match.js"
import type { SessionStatus } from "./session-status.js"

const START = new Date("2026-12-29T23:00:00Z")

function matchOf(number: number, status: MatchStatus): MatchSummary {
  return {
    id: `match_${String(number)}`,
    number,
    status,
    teamAId: "yellow",
    teamBId: "red",
    advancingTeamId: null,
    queueTeamId: null,
    startedAt: START,
    endedAt: status === "in_progress" ? null : START,
  }
}

const failingWith = (code: string) => expect.objectContaining({ code })

describe("the step", () => {
  it.each([
    ["queue_team_missing", "queue_team"],
    ["ready", "leaving"],
    ["nothing_to_do", "ready"],
  ] as const)("with the rotation %s is %s", (rotation, step) => {
    expect(stepOfRotation(rotation)).toBe(step)
  })

  it.each<[SessionStatus, MatchStatus[], string | null]>([
    ["drawn", [], null],
    ["closed", ["finished"], null],
    ["in_progress", ["finished", "in_progress"], null],
    ["in_progress", ["awaiting_tiebreak"], "tiebreak"],
    ["in_progress", ["finished", "finished"], "limit_reached"],
  ])(
    "without a next match to await, in a session %s with %j, is %s",
    (status, statuses, step) => {
      const matches = statuses.map((each, index) => matchOf(index + 1, each))
      expect(stepWithoutNextMatch({ status }, matches)).toBe(step)
    }
  )
})

describe("requireRotationDone (RN-096)", () => {
  it("only holds the match while the rotation is to do", () => {
    for (const step of ["queue_team", "leaving"] as const) {
      expect(() => requireRotationDone(step)).toThrow(
        failingWith("rotation_pending")
      )
    }
    for (const step of ["ready", "tiebreak", "limit_reached", null] as const) {
      expect(() => requireRotationDone(step)).not.toThrow()
    }
  })
})

describe("requireLastMatch", () => {
  const matches = [matchOf(1, "finished"), matchOf(2, "finished")]

  it("answers the last one, and refuses one that another already followed", () => {
    expect(requireLastMatch(matches, "match_2")).toBe(matches[1])
    expect(() => requireLastMatch(matches, "match_1")).toThrow(
      failingWith("rotation_already_applied")
    )
  })
})

describe("requireSeenEntering", () => {
  it("accepts only the same players in the same order", () => {
    const entering = ["ana", "bia"]
    expect(() => requireSeenEntering(entering, ["ana", "bia"])).not.toThrow()
    for (const seen of [["ana"], ["bia", "ana"], ["ana", "bia", "caio"]]) {
      expect(() => requireSeenEntering(entering, seen)).toThrow(
        failingWith("entering_players_changed")
      )
    }
  })
})
