import { expect, it, vi } from "vitest"
import type { Match } from "../domain/match.js"
import { MatchCloser } from "./match-closer.js"

const START = new Date("2026-12-29T23:00:00Z")
const ref = { groupId: "group_1", sessionId: "tonight", matchId: "match_2" }
const matchOf = (number: number): Match => ({
  ...{ id: `match_${String(number)}`, number, status: "finished" },
  ...{ teamAId: "yellow", teamBId: "red" },
  ...{ advancingTeamId: null, queueTeamId: null },
  ...{ startedAt: START, endedAt: START, endedBy: null, pauses: [] },
})

it.each([
  ["none", []],
  ["fixed", [{ ...ref, matchId: "match_1" }]],
  ["per_team", [{ ...ref, matchId: "match_1" }]],
] as const)(
  "reads who gave a goal before the match only when there are goalkeepers (%s)",
  async (goalkeeperMode, read) => {
    const listEvents = vi.fn().mockResolvedValue([])
    const closer = new MatchCloser(
      {
        listParticipations: async () => [],
        listMatches: async () => [matchOf(1), matchOf(2)],
      },
      { closeParticipations: async () => {} },
      { keepAfter: async () => {} },
      { listEvents },
      { save: async () => {} }
    )

    await closer.close(ref, {
      ...{ session: { config: { goalkeeperMode } }, match: matchOf(2) },
      ...{ endedAt: START.getTime(), roster: { players: [], teams: [] } },
    })

    expect(listEvents.mock.calls).toEqual(read.map((one) => [one]))
  }
)
