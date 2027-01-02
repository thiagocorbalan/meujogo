import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  matchRoleSchema,
  matchSchema,
  matchStatusSchema,
  pauseRequestSchema,
  resumeRequestSchema,
  sessionMatchSchema,
  startMatchRequestSchema,
} from "./matches.ts"
import { MAX_PLAYED_SECONDS } from "./played-seconds.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "0")}`

const TEAM_A = idOf(1)
const TEAM_B = idOf(2)
const PAUSE = idOf(3)
const SECOND_INVALID = "Tempo de jogo inválido."

const identity = {
  id: idOf(10),
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "goalkeeper",
  type: "regular",
  elo: 1287,
  isMe: false,
}
const player = { ...identity, role: "goalkeeper" }

const teamA = {
  id: TEAM_A,
  name: "Time Amarelo",
  colorName: "Amarelo",
  colorHex: "#F2C200",
  players: [player],
}

const match = {
  id: idOf(4),
  number: 1,
  status: "in_progress",
  teams: { a: teamA, b: { ...teamA, id: TEAM_B, players: [] } },
  participations: [
    {
      playerId: player.id,
      teamId: TEAM_A,
      role: "outfield",
      enteredAtS: 0,
      leftAtS: 40,
    },
    {
      playerId: player.id,
      teamId: TEAM_A,
      role: "goalkeeper",
      enteredAtS: 40,
      leftAtS: null,
    },
  ],
  people: [identity],
  reservedGoalkeeperIds: [idOf(11)],
  startedAt: "2026-12-29T23:00:00.000Z",
  endedAt: null,
  endedBy: null,
  pauses: [
    {
      clientEventId: PAUSE,
      pausedAt: "2026-12-29T23:01:00.000Z",
      resumedAt: null,
    },
  ],
  events: [
    {
      id: idOf(5),
      type: "goal",
      minuteS: 60,
      teamId: TEAM_A,
      playerId: player.id,
      relatedPlayerId: null,
      isPenalty: false,
      recordedByMe: true,
    },
  ],
  voidedEventIds: [idOf(6)],
  undoableEventId: idOf(5),
  score: { a: 1, b: 0 },
  durationMin: 10,
  advancingTeamId: null,
  canReopen: false,
  serverNow: "2026-12-29T23:05:00.000Z",
  lastFinishedAt: null,
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("the states of a match", () => {
  it("are the ones of the spec", () => {
    expect(matchStatusSchema.options).toEqual([
      "in_progress",
      "awaiting_tiebreak",
      "finished",
    ])
    expect(matchRoleSchema.options).toEqual(["outfield", "goalkeeper"])
  })
})

describe("matchSchema", () => {
  it("accepts a paused match, with the id that resumes it", () => {
    expect(matchSchema.parse(match)).toEqual(match)
  })

  it("accepts a match that is over", () => {
    const over = {
      ...match,
      status: "finished",
      endedAt: "2026-12-29T23:10:00.000Z",
      endedBy: { name: "Pedro", isMe: false },
      advancingTeamId: TEAM_B,
      lastFinishedAt: "2026-12-29T23:10:00.000Z",
    }
    expect(matchSchema.parse(over)).toEqual(over)
  })

  it("tells only the name of who ended it", () => {
    const endedBy = { name: "Pedro", isMe: false }
    const leaking = { ...endedBy, userId: "pedro", email: "pedro@example.com" }
    expect(matchSchema.parse({ ...match, endedBy: leaking }).endedBy).toEqual(
      endedBy
    )
  })

  it("drops the attributes of the players and what is not of the contract (RN-216)", () => {
    const leaking = { ...player, skill: "high", userId: "pedro" }
    const teams = { ...match.teams, a: { ...teamA, players: [leaking] } }
    const people = [{ ...identity, status: "injured", email: "p@example.com" }]
    expect(
      matchSchema.parse({ ...match, teams, people, groupId: "1" })
    ).toEqual(match)
  })

  it.each([
    { number: 0 },
    { status: "canceled" },
    { teams: { a: teamA } },
    { startedAt: null },
    { participations: undefined },
    { people: undefined },
    { reservedGoalkeeperIds: undefined },
    { pauses: [{ pausedAt: match.startedAt, resumedAt: null }] },
    { events: [{ type: "goal" }] },
    { voidedEventIds: undefined },
    { undoableEventId: undefined },
    { score: undefined },
    { durationMin: 2 },
    { durationMin: 301 },
    { durationMin: 90.5 },
    { canReopen: undefined },
    { serverNow: undefined },
    { lastFinishedAt: undefined },
  ])("refuses %j", (change) => {
    expect(matchSchema.safeParse({ ...match, ...change }).success).toBe(false)
  })

  it.each([3, 60, 90, 300])("accepts a match of %i min", (durationMin) => {
    expect(matchSchema.parse({ ...match, durationMin }).durationMin).toBe(
      durationMin
    )
  })
})

describe("sessionMatchSchema", () => {
  const listed = {
    id: match.id,
    number: 1,
    status: "finished",
    teamAId: TEAM_A,
    teamBId: TEAM_B,
    advancingTeamId: TEAM_A,
    score: { a: 2, b: 1 },
  }

  it("accepts a match with and without who stays", () => {
    expect(sessionMatchSchema.parse(listed)).toEqual(listed)
    expect(
      sessionMatchSchema.safeParse({ ...listed, advancingTeamId: null }).success
    ).toBe(true)
  })

  it.each([
    { number: 1.5 },
    { teamAId: "a" },
    { advancingTeamId: undefined },
    { score: { a: 1 } },
  ])("refuses %j", (change) => {
    expect(sessionMatchSchema.safeParse({ ...listed, ...change }).success).toBe(
      false
    )
  })
})

describe("startMatchRequestSchema (UC-11)", () => {
  it("has a single spelling per id", () => {
    expect(
      startMatchRequestSchema.parse({
        teamAId: TEAM_A.toUpperCase(),
        teamBId: TEAM_B,
      })
    ).toEqual({ teamAId: TEAM_A, teamBId: TEAM_B })
  })

  it("leaves the same team twice to the answer of the server", () => {
    const sameTeam = { teamAId: TEAM_A, teamBId: TEAM_A }
    expect(startMatchRequestSchema.parse(sameTeam)).toEqual(sameTeam)
  })

  it("says which team is wrong", () => {
    expect(issuesOf(startMatchRequestSchema, { teamAId: "yellow" })).toEqual([
      ["teamAId", "Time inválido."],
      ["teamBId", "Time inválido."],
    ])
  })
})

describe("pauseRequestSchema and resumeRequestSchema (RN-072)", () => {
  const pause = { playedS: 60, clientEventId: PAUSE }
  const resume = { ...pause, pausedForS: 40 }

  it("accept the request, with a single spelling per id", () => {
    const clientEventId = PAUSE.toUpperCase()
    expect(pauseRequestSchema.parse({ ...pause, clientEventId })).toEqual(pause)
    expect(resumeRequestSchema.parse({ ...resume, clientEventId })).toEqual(
      resume
    )
  })

  it("accept from zero to a day", () => {
    for (const seconds of [0, MAX_PLAYED_SECONDS]) {
      const request = { ...resume, playedS: seconds, pausedForS: seconds }
      expect(resumeRequestSchema.parse(request)).toEqual(request)
    }
  })

  it.each([-1, 1.5, MAX_PLAYED_SECONDS + 1, "60", null, undefined])(
    "refuse %j as seconds",
    (seconds) => {
      expect(
        issuesOf(pauseRequestSchema, { ...pause, playedS: seconds })
      ).toEqual([["playedS", SECOND_INVALID]])
      expect(
        issuesOf(resumeRequestSchema, { ...resume, pausedForS: seconds })
      ).toEqual([["pausedForS", "Tempo de pausa inválido."]])
    }
  )

  it("refuse a request without the id of the pause", () => {
    expect(issuesOf(pauseRequestSchema, { playedS: 60 })).toEqual([
      ["clientEventId", "Pausa inválida."],
    ])
  })
})
