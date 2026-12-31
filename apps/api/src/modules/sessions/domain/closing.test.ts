import { describe, expect, it } from "vitest"
import type { GroupRole } from "../../../kernel/group-role.js"
import { requireClosable } from "./closing.js"
import type { MatchStatus, MatchSummary } from "./match.js"
import type { SessionStatus } from "./session-status.js"

const PLANNED = 2

function matchesOf(...statuses: MatchStatus[]): MatchSummary[] {
  return statuses.map((status, index) => ({
    id: `match_${String(index)}`,
    number: index + 1,
    status,
    teamAId: "a",
    teamBId: "b",
    advancingTeamId: null,
    queueTeamId: null,
    startedAt: new Date(0),
    endedAt: status === "in_progress" ? null : new Date(1),
  }))
}

const closing =
  (
    role: GroupRole,
    matches: readonly MatchSummary[],
    status: SessionStatus = "in_progress"
  ) =>
  () =>
    requireClosable(role, { status, plannedMatches: PLANNED }, matches)

const refusal = (code: string) => expect.objectContaining({ code })

describe("requireClosable (UC-21)", () => {
  it("lets the moderator close only after the planned matches (RN-105)", () => {
    expect(closing("moderator", matchesOf("finished"))).toThrow(
      refusal("only_admin_before_limit")
    )
    expect(
      closing("moderator", matchesOf("finished", "finished"))
    ).not.toThrow()
  })

  it.each(["admin", "owner"] as const)("lets the %s close before", (role) => {
    expect(closing(role, matchesOf("finished"))).not.toThrow()
  })

  it.each(["in_progress", "awaiting_tiebreak"] as const)(
    "refuses everyone while a match is %s",
    (status) => {
      const matches = matchesOf("finished", status)

      expect(closing("owner", matches)).toThrow(refusal("match_in_progress"))
      expect(closing("moderator", matches)).toThrow(
        refusal("match_in_progress")
      )
    }
  )

  it.each(["preparing", "drawn", "canceled", "voided"] as const)(
    "refuses a session that is %s",
    (status) => {
      expect(closing("owner", [], status)).toThrow(
        refusal("invalid_transition")
      )
    }
  )
})
