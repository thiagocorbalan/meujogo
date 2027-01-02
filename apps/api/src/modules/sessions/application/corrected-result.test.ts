import type { MatchEvent } from "@meujogo/engines"
import { beforeEach, describe, expect, it } from "vitest"
import type { Match } from "../domain/match.js"
import { CorrectedResult } from "./corrected-result.js"
import { toClock } from "./match-clock.js"
import { MatchCloser } from "./match-closer.js"
import { MatchGoalkeepers } from "./match-goalkeepers.js"

const START = new Date("2026-12-29T23:00:00Z")
const ref = { groupId: "group_1", sessionId: "tonight", matchId: "match_1" }

const DRAWN: Match = {
  ...{ id: "match_1", number: 1, status: "finished" },
  ...{ teamAId: "yellow", teamBId: "red" },
  ...{ advancingTeamId: null, queueTeamId: "red" },
  ...{ startedAt: START, endedAt: START, endedBy: null, pauses: [] },
}

const goalOf = (teamId: string, clientEventId: string): MatchEvent => ({
  ...{ type: "goal", clientEventId, teamId, playerId: `${teamId}_1` },
  ...{ relatedPlayerId: null, minuteS: 1 },
  ...{ isPenalty: false, isVoided: false },
})

const unexpected = () => Promise.reject(new Error("unexpected"))

/** The team that receives the queue, each time that it was written. */
let queueTeams: (string | null)[]
let result: CorrectedResult

beforeEach(() => {
  queueTeams = []
  const writer = {
    startSession: unexpected,
    startMatch: unexpected,
    savePause: unexpected,
    endMatch: unexpected,
    settleMatch: unexpected,
    askTiebreak: unexpected,
    reopenMatch: unexpected,
    saveParticipations: unexpected,
    correctStays: unexpected,
    closeParticipations: unexpected,
  }
  const setups = {
    readSetup: unexpected,
    saveVests: unexpected,
    saveSetup: unexpected,
    savePlan: unexpected,
  }
  const matches = {
    listMatches: async () => [DRAWN],
    findMatch: unexpected,
    listParticipations: unexpected,
  }
  result = new CorrectedResult(
    { read: async () => ({ players: [], teams: [] }) },
    matches,
    writer,
    {
      saveQueueTeam: async (_ref, teamId) => void queueTeams.push(teamId),
      saveMoves: unexpected,
      createTeam: unexpected,
    },
    new MatchCloser(
      matches,
      writer,
      new MatchGoalkeepers(setups, setups),
      { listEvents: unexpected },
      { save: unexpected }
    )
  )
})

const settle = (match: Match, corrected: readonly MatchEvent[]) => {
  const { teamAId, teamBId } = match
  const state = {
    ...{ teams: { teamAId, teamBId }, stays: [], events: [] },
    ...{ clock: toClock(match), assistsEnabled: true, undoableEventId: null },
    playersPerTeam: 3,
  }
  const session = { config: { goalkeeperMode: "none" } } as const
  return result.settle(ref, { session, match, state }, corrected)
}

describe("the team chosen in a draw to receive the queue", () => {
  it("is forgotten when the correction gives a winner", async () => {
    await settle(DRAWN, [goalOf("yellow", "1")])
    expect(queueTeams).toEqual([null])
  })

  it("stays while the score is still a draw", async () => {
    await settle(DRAWN, [goalOf("yellow", "1"), goalOf("red", "2")])
    expect(queueTeams).toEqual([])
  })

  it("is not written when nobody had chosen it", async () => {
    await settle({ ...DRAWN, queueTeamId: null }, [goalOf("yellow", "1")])
    expect(queueTeams).toEqual([])
  })
})
