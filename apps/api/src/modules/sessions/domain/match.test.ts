import { describe, expect, it } from "vitest"
import { ForbiddenError } from "../../../kernel/domain-error.js"
import {
  EmptyTeamError,
  MatchInProgressError,
  MatchLimitReachedError,
  MatchNotRunningError,
  OnlyAdminBeforeTimeError,
  SameTeamError,
} from "./match-errors.js"
import {
  canReopen,
  lastFinishedAtOf,
  requireAssistAuthor,
  requireOpenToAssist,
  requirePlayersInTeams,
  requireStartable,
  requireTimeToFinish,
  statusAfterEnd,
  teamIdsOnField,
  type MatchSummary,
} from "./match.js"
import { InvalidTransitionError } from "./session-errors.js"
import type { SessionStatus } from "./session-status.js"

const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 23, minute))
const teams = { teamAId: "yellow", teamBId: "red" }

function matchOf(change: Partial<MatchSummary> = {}): MatchSummary {
  return {
    id: "match_1",
    number: 1,
    status: "finished",
    ...teams,
    advancingTeamId: null,
    queueTeamId: null,
    startedAt: at(0),
    endedAt: at(10),
    ...change,
  }
}

describe("requireStartable (UC-11)", () => {
  const start = (
    change: {
      status?: SessionStatus
      matches?: MatchSummary[]
      teamBId?: string
    } = {}
  ) =>
    requireStartable(
      { status: change.status ?? "in_progress", plannedMatches: 2 },
      change.matches ?? [],
      { ...teams, teamBId: change.teamBId ?? "red" }
    )

  it("accepts the first match and the ones after a finished one", () => {
    expect(() => start({ status: "drawn" })).not.toThrow()
    expect(() => start({ matches: [matchOf()] })).not.toThrow()
  })

  it.each(["preparing", "closed", "canceled", "voided"] as const)(
    "refuses a %s session",
    (status) => {
      expect(() => start({ status })).toThrow(InvalidTransitionError)
    }
  )

  it.each(["in_progress", "awaiting_tiebreak"] as const)(
    "refuses while another match is %s (E1)",
    (status) => {
      const matches = [matchOf({ status })]
      expect(() => start({ matches })).toThrow(MatchInProgressError)
    }
  )

  it("refuses beyond the planned matches (E3)", () => {
    const matches = [matchOf(), matchOf({ id: "match_2", number: 2 })]
    expect(() => start({ matches })).toThrow(MatchLimitReachedError)
  })

  it("refuses a team against itself (E2)", () => {
    expect(() => start({ teamBId: "yellow" })).toThrow(SameTeamError)
  })
})

describe("requirePlayersInTeams", () => {
  it("accepts a team that is short, and names the one without anybody", () => {
    const short = { name: "Time Preto", size: 1 }
    expect(() => requirePlayersInTeams([short])).not.toThrow()

    const empty = { name: "Time Azul", size: 0 }
    expect(() => requirePlayersInTeams([short, empty])).toThrow(EmptyTeamError)
    expect(new EmptyTeamError("Time Azul").details).toEqual({
      teamName: "Time Azul",
    })
  })
})

describe("requireTimeToFinish (RN-069)", () => {
  it.each(["owner", "admin"] as const)("lets the %s end it early", (role) => {
    expect(() => requireTimeToFinish(role, 1)).not.toThrow()
  })

  it("lets the moderator end it only when the time is up", () => {
    expect(() => requireTimeToFinish("moderator", 0)).not.toThrow()
    expect(() => requireTimeToFinish("moderator", 1)).toThrow(
      OnlyAdminBeforeTimeError
    )
  })
})

describe("statusAfterEnd (RN-091)", () => {
  const draw = { a: 1, b: 1 }

  it("waits for the tiebreak only in a draw of the first match, with 3 teams or more", () => {
    expect(statusAfterEnd(1, 3, draw)).toBe("awaiting_tiebreak")
    expect(statusAfterEnd(1, 2, draw)).toBe("finished")
    expect(statusAfterEnd(2, 3, draw)).toBe("finished")
    expect(statusAfterEnd(1, 3, { a: 1, b: 2 })).toBe("finished")
  })
})

describe("completing an assist", () => {
  const moderator = { userId: "mila", role: "moderator" } as const

  it("is for who recorded the goal and for the admin", () => {
    expect(() => requireAssistAuthor(moderator, "mila")).not.toThrow()
    for (const role of ["admin", "owner"] as const) {
      for (const recordedBy of ["mila", null]) {
        const author = { userId: "ana", role }
        expect(() => requireAssistAuthor(author, recordedBy)).not.toThrow()
      }
    }
    for (const recordedBy of ["ana", null]) {
      expect(() => requireAssistAuthor(moderator, recordedBy)).toThrow(
        ForbiddenError
      )
    }
  })

  it("waits for no end of the match, unless by the admin with the session open", () => {
    expect(() =>
      requireOpenToAssist("moderator", "in_progress", null)
    ).not.toThrow()
    expect(() => requireOpenToAssist("moderator", "in_progress", 0)).toThrow(
      MatchNotRunningError
    )
    expect(() => requireOpenToAssist("admin", "in_progress", 0)).not.toThrow()
    expect(() => requireOpenToAssist("owner", "closed", 0)).toThrow(
      InvalidTransitionError
    )
  })
})

describe("teamIdsOnField", () => {
  it("has the teams of the open match, also while the tiebreak is awaited", () => {
    expect(teamIdsOnField([])).toEqual([])
    expect(teamIdsOnField([matchOf()])).toEqual([])
    for (const status of ["in_progress", "awaiting_tiebreak"] as const) {
      const open = matchOf({ status, teamAId: "black" })
      expect(teamIdsOnField([matchOf(), open])).toEqual(["black", "red"])
    }
  })
})

describe("lastFinishedAtOf (RN-071)", () => {
  it("is the end of the last finished match", () => {
    expect(lastFinishedAtOf([])).toBeNull()
    expect(
      lastFinishedAtOf([
        matchOf(),
        matchOf({ number: 2, endedAt: at(22) }),
        matchOf({ number: 3, status: "awaiting_tiebreak", endedAt: at(40) }),
      ])
    ).toEqual(at(22))
  })
})

describe("canReopen (UC-18)", () => {
  const playing = { leftAtS: null }
  const left = { leftAtS: 600 }

  it("is only while the tiebreak is awaited and somebody is still on the field", () => {
    const awaiting = { status: "awaiting_tiebreak" } as const
    expect(canReopen(awaiting, [left, playing])).toBe(true)
    expect(canReopen(awaiting, [left])).toBe(false)
    for (const status of ["in_progress", "finished"] as const) {
      expect(canReopen({ status }, [playing])).toBe(false)
    }
  })
})
