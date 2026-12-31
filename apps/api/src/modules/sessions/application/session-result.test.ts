import { describe, expect, it } from "vitest"
import type { MatchSummary } from "../domain/match.js"
import { championIdsOf, resultOf, type PlayedNight } from "./session-result.js"

const PLAYERS = [
  { id: "x", elo: 1200 },
  { id: "y", elo: 1600 },
  { id: "keeper", elo: 1300 },
  { id: "bench", elo: 1000 },
]

const matchOf = (id: string): MatchSummary => ({
  id,
  number: 1,
  status: "finished",
  teamAId: "a",
  teamBId: "b",
  advancingTeamId: null,
  queueTeamId: null,
  startedAt: new Date(0),
  endedAt: new Date(1),
})

const stay = (
  playerId: string,
  teamId: string,
  role: "outfield" | "goalkeeper" = "outfield"
) => ({ matchId: "m1", playerId, teamId, role, enteredAtS: 0 })

function nightOf(change: Partial<PlayedNight> = {}): PlayedNight {
  return {
    config: { eloKFactor: 32, goalkeeperMode: "fixed" },
    teams: [{ id: "a" }, { id: "b" }, { id: "c" }],
    players: PLAYERS,
    matches: [matchOf("m1")],
    events: new Map([["m1", [{ type: "goal", teamId: "a" }]]]),
    stays: [stay("x", "a"), stay("y", "b"), stay("keeper", "b", "goalkeeper")],
    ...change,
  }
}

describe("resultOf", () => {
  it("ranks every team of the session by the score of the events (CALC-04)", () => {
    const { standings } = resultOf(
      nightOf({
        events: new Map([["m1", [{ type: "own_goal", teamId: "a" }]]]),
      })
    )

    expect(standings).toMatchObject([
      { teamId: "b", position: 1, points: 3, goalsFor: 1, isChampion: true },
      { teamId: "c", position: 2, points: 0, matches: 0, isChampion: false },
      { teamId: "a", position: 3, points: 0, goalsAgainst: 1 },
    ])
  })

  it("has co-champions when nothing tells them apart (RN-102)", () => {
    const { standings } = resultOf(nightOf({ events: new Map() }))

    expect(championIdsOf(standings)).toEqual(["a", "b"])
  })

  it("starts from the ELO of who played, by the K and the goalkeepers of the session (CALC-07)", () => {
    const { elo } = resultOf(nightOf())

    // 32 × (1 − 1/11)
    const delta = expect.closeTo(29.0909, 4)
    expect(elo).toEqual([
      { playerId: "x", before: 1200, delta, after: 1229 },
      {
        ...{ playerId: "y", before: 1600, after: 1571 },
        delta: expect.closeTo(-29.0909, 4),
      },
    ])
  })
})
