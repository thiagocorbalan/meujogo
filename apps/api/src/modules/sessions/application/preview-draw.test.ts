import { beforeEach, describe, expect, it } from "vitest"
import type { AttendancePlayer } from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import { DrawPoolLoader } from "./draw-pool-loader.js"
import { DrawStateLoader } from "./draw-state-loader.js"
import type { RosterPlayer } from "./ports/attendance-roster.js"
import type { GoalTally } from "./ports/goal-history.js"
import { PreviewDraw, type DrawRequest } from "./preview-draw.js"

const REF = { groupId: "group_1", sessionId: "session_1" }
const NOTHING_BEFORE = { previousTeams: [] }

const SESSION: Session = {
  id: "session_1",
  startsAt: new Date("2026-12-29T23:00:00Z"),
  status: "preparing",
  matchFormat: "short",
  plannedMatches: 6,
  venue: { id: "venue_1", name: null, address: null, mapsUrl: null },
  config: {
    fieldPlayersPerTeam: 2,
    maxTeams: 2,
    sessionDurationMin: 60,
    matchDurationMin: 10,
    changeoverEnabled: false,
    changeoverMin: 2,
    goalkeeperMode: "fixed",
    rotationMode: "two_in_a_row",
    leftoverPolicy: "rotate_loser",
    assistsEnabled: true,
    drawMode: "balanced",
    eloKFactor: 32,
  },
}

let players: RosterPlayer[]
let tallies: GoalTally[]
let seed: number

beforeEach(() => {
  players = []
  tallies = []
  seed = 1
})

function given(id: string, answer: AttendancePlayer["answer"] = "confirmed") {
  players.push({
    id,
    userId: null,
    name: id,
    nickname: null,
    avatarKey: null,
    position: "outfield",
    type: "regular",
    elo: 1200,
    registration: "active",
    answer,
    queuePosition: null,
    teamId: null,
  })
}

async function draw(request: DrawRequest) {
  const attributes = {
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
  } as const
  const states = new DrawStateLoader(
    { find: async () => SESSION },
    new DrawPoolLoader(
      { read: async () => ({ players, teams: [] }) },
      (text) => text
    ),
    {
      readAttributes: async () =>
        new Map(players.map(({ id }) => [id, attributes])),
    },
    { listTallies: async () => tallies }
  )
  const { teams, queue } = await new PreviewDraw(
    states,
    { readVestSet: async () => [] },
    () => seed
  ).execute(REF, "admin", request)
  return {
    teams: teams.map((team) => team.players.map(({ id }) => id)),
    queue: queue.map(({ id }) => id),
    goals: teams.map(({ summary }) => summary.goalsPerMatch),
  }
}

describe("PreviewDraw", () => {
  it("follows the seed: the same one repeats the draw", async () => {
    for (const id of ["a", "b", "c", "d", "e", "f", "g"]) given(id)
    const request = { mode: "random", ...NOTHING_BEFORE } as const

    const first = await draw(request)

    expect(await draw(request)).toEqual(first)
    seed = 2
    expect(await draw(request)).not.toEqual(first)
  })

  it("weighs who scores the most, and the average of the group for who played little (RN-218)", async () => {
    for (const id of ["a", "b", "c", "d"]) given(id)
    given("out", null)
    tallies = [
      { playerId: "a", goals: 20, matches: 10 },
      { playerId: "b", goals: 20, matches: 10 },
      { playerId: "out", goals: 0, matches: 20 },
      { playerId: "c", goals: 0, matches: 0 },
    ]

    const { teams, goals } = await draw({ mode: "balanced", ...NOTHING_BEFORE })

    expect(teams.map((team) => team.filter((id) => id < "c").length)).toEqual([
      1, 1,
    ])
    expect(goals).toEqual([3, 3])
  })
})
