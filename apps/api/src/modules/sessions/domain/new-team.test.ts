import { describe, expect, it } from "vitest"
import { requireNewTeam, type NewTeamSituation } from "./new-team.js"
import type { SessionStatus } from "./session-status.js"

const config = { fieldPlayersPerTeam: 5, maxTeams: 4 }

function form(
  {
    status = "in_progress",
    ...change
  }: Partial<Omit<NewTeamSituation, "session">> & { status?: SessionStatus },
  position = 3
) {
  const session = { status, plannedMatches: 6, config }
  return () =>
    requireNewTeam(
      {
        ...{ matchCount: 1, teamCount: 2, queuedPlayers: 5 },
        ...change,
        session: session as NewTeamSituation["session"],
      },
      position
    )
}

describe("requireNewTeam (RN-098)", () => {
  it("accepts a full team in the next place", () => {
    expect(form({})).not.toThrow()
    expect(form({ matchCount: 5, teamCount: 3 }, 4)).not.toThrow()
  })

  it.each([
    ["before the first match", { status: "drawn" }, 3, "invalid_transition"],
    ["in a closed session", { status: "closed" }, 3, "invalid_transition"],
    ["without a match to come", { matchCount: 6 }, 3, "match_limit_reached"],
    ["in a place already taken", { teamCount: 3 }, 3, "team_already_formed"],
    [
      "beyond the teams of the group",
      { teamCount: 4 },
      5,
      "team_limit_reached",
    ],
    ["skipping a place", {}, 4, "invalid_transition"],
    ["with a short queue", { queuedPlayers: 4 }, 3, "queue_too_short"],
  ] as const)("refuses a team %s", (_when, change, position, code) => {
    expect(form(change, position)).toThrow(expect.objectContaining({ code }))
  })
})
