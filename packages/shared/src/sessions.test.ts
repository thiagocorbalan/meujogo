import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  createSessionRequestSchema,
  currentSessionResponseSchema,
  gameSessionStatusSchema,
  sessionConfigSchema,
  sessionSameDayErrorSchema,
  sessionSchema,
} from "./sessions.ts"

const VENUE_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"
const DATE_INVALID = "Escolha um dia e uma hora válidos."
const VENUE_INVALID = "Escolha uma das quadras ativas do grupo."

const config = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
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
}

const session = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-000000000001",
  startsAt: "2026-12-29T23:00:00.000Z",
  status: "preparing",
  matchFormat: "short",
  plannedMatches: 6,
  venue: {
    id: VENUE_ID,
    name: "Arena do Zé",
    address: "Rua A, 10",
    mapsUrl: "https://maps.app.goo.gl/abc",
  },
  config,
  teams: [],
  queue: [],
  setup: null,
  matches: [],
  changeover: null,
  result: null,
}

const match = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-0000000000b1",
  number: 1,
  status: "finished",
  teamAId: "3f0c2b1e-8a4d-4c6f-9b7e-00000000000a",
  teamBId: "3f0c2b1e-8a4d-4c6f-9b7e-00000000000b",
  advancingTeamId: null,
  score: { a: 0, b: 0 },
}

const player = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-000000000002",
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1287,
  isMe: false,
}

const team = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-00000000000a",
  name: "Time Amarelo",
  colorName: "Amarelo",
  colorHex: "#F2C200",
  position: 1,
  players: [player],
}

const request = { startsAt: "2026-12-29T23:00:00Z", venueId: VENUE_ID }

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => ({ path, message }))
}

describe("gameSessionStatusSchema", () => {
  it("has the six states of a session", () => {
    expect(gameSessionStatusSchema.options).toEqual([
      "preparing",
      "drawn",
      "in_progress",
      "closed",
      "canceled",
      "voided",
    ])
  })
})

describe("sessionConfigSchema (RN-010, RN-012)", () => {
  it("keeps only what a session copies from the group", () => {
    expect(
      sessionConfigSchema.parse({
        ...config,
        requiresApproval: true,
        defaultVenueId: VENUE_ID,
        initialElo: 1200,
      })
    ).toEqual(config)
  })

  it.each(Object.keys(config))("requires %s", (field) => {
    expect(
      sessionConfigSchema.safeParse({ ...config, [field]: undefined }).success
    ).toBe(false)
  })

  it("has the ranges of the group", () => {
    expect(
      sessionConfigSchema.safeParse({ ...config, maxTeams: 7 }).success
    ).toBe(false)
  })
})

describe("sessionSchema", () => {
  it("accepts a session", () => {
    expect(sessionSchema.parse(session)).toEqual(session)
  })

  it("accepts the teams and the queue, and drops the attributes (RN-216)", () => {
    const leaking = { ...player, skill: "high", pace: "fast", userId: "pedro" }

    expect(
      sessionSchema.parse({
        ...session,
        teams: [{ ...team, players: [leaking], summary: { skill: 8 } }],
        queue: [leaking],
      })
    ).toEqual({ ...session, teams: [team], queue: [player] })
  })

  it("accepts the matches, and the changeover by the clock of the server (RN-071)", () => {
    const between = {
      ...session,
      status: "in_progress",
      matches: [match],
      changeover: {
        lastFinishedAt: "2026-12-29T23:10:00.000Z",
        serverNow: "2026-12-29T23:11:42.000Z",
      },
    }

    expect(sessionSchema.parse(between)).toEqual(between)
  })

  it("accepts the result of a closed one", () => {
    const closed = {
      ...session,
      status: "closed",
      result: {
        standings: [
          {
            ...{ teamId: team.id, position: 1, points: 3, matches: 1 },
            ...{ wins: 1, draws: 0, losses: 0 },
            ...{ goalsFor: 2, goalsAgainst: 1, goalDifference: 1 },
          },
        ],
        champions: [team.id],
        elo: [{ ...player, before: 1271, after: 1287, delta: 16 }],
        closedAt: "2026-12-30T01:00:00.000Z",
      },
    }

    expect(sessionSchema.parse(closed)).toEqual(closed)
  })

  it("accepts a venue without a name, an address and a link", () => {
    const venue = { id: VENUE_ID, name: null, address: null, mapsUrl: null }

    expect(sessionSchema.parse({ ...session, venue }).venue).toEqual(venue)
  })

  it("leaves out what is not of the contract", () => {
    const venue = { ...session.venue, vestSet: [], isDefault: true }

    expect(sessionSchema.parse({ ...session, venue, groupId: "1" })).toEqual(
      session
    )
  })

  it.each([
    { status: "preparacao" },
    { matchFormat: undefined },
    { matchFormat: "long" },
    { plannedMatches: 0 },
    { plannedMatches: 1.5 },
    { startsAt: "2026-12-29" },
    { venue: null },
    { teams: undefined },
    { teams: [{ ...team, position: 0 }] },
    { queue: undefined },
    { setup: undefined },
    { matches: undefined },
    { matches: [{ ...match, number: 0 }] },
    { changeover: undefined },
    { result: undefined },
    { changeover: { lastFinishedAt: "2026-12-29T23:10:00.000Z" } },
    { config: { ...config, drawMode: "other" } },
  ])("refuses %j", (change) => {
    expect(sessionSchema.safeParse({ ...session, ...change }).success).toBe(
      false
    )
  })
})

describe("createSessionRequestSchema (UC-06)", () => {
  it("does not take the same day as confirmed by default", () => {
    expect(createSessionRequestSchema.parse(request)).toEqual({
      ...request,
      confirmSameDay: false,
    })
  })

  it("accepts the confirmation and another time zone", () => {
    const confirmed = {
      ...request,
      startsAt: "2026-12-29T20:00:00-03:00",
      confirmSameDay: true,
    }

    expect(createSessionRequestSchema.parse(confirmed)).toEqual(confirmed)
  })

  it.each([
    undefined,
    null,
    "",
    "29/12/2026",
    "2026-12-29",
    "2026-12-29T20:00:00",
    "2026-02-30T20:00:00Z",
    "0000-01-01T00:00:00Z",
    "1999-12-31T23:59:59Z",
    "2100-01-01T00:00:00Z",
    1_798_000_000_000,
  ])("refuses the date %j", (startsAt) => {
    expect(
      issuesOf(createSessionRequestSchema, { ...request, startsAt })
    ).toEqual([{ path: ["startsAt"], message: DATE_INVALID }])
  })

  it.each([undefined, null, "", "1"])("refuses the venue %j", (venueId) => {
    expect(
      issuesOf(createSessionRequestSchema, { ...request, venueId })
    ).toEqual([{ path: ["venueId"], message: VENUE_INVALID }])
  })

  it.each([null, "true", 1])("refuses the confirmation %j", (value) => {
    expect(
      issuesOf(createSessionRequestSchema, {
        ...request,
        confirmSameDay: value,
      })?.map(({ path }) => path)
    ).toEqual([["confirmSameDay"]])
  })
})

describe("currentSessionResponseSchema", () => {
  const newSession = { plannedMatches: 6, matchDurationMin: 10 }

  it.each([
    { session, suggestedStartsAt: "2027-01-05T23:00:00.000Z", newSession },
    { session: null, suggestedStartsAt: null, newSession },
  ])("accepts %#", (response) => {
    expect(currentSessionResponseSchema.parse(response)).toEqual(response)
  })

  it("always tells what a new session would have", () => {
    expect(
      currentSessionResponseSchema.safeParse({
        session: null,
        suggestedStartsAt: null,
      }).success
    ).toBe(false)
  })
})

describe("sessionSameDayErrorSchema", () => {
  it("carries the time of the session that already exists", () => {
    const error = {
      code: "session_same_day",
      message: "Já existe um jogo neste dia.",
      details: { startsAt: "2026-12-29T23:00:00.000Z" },
    }

    expect(sessionSameDayErrorSchema.parse(error)).toEqual(error)
    expect(
      sessionSameDayErrorSchema.safeParse({ ...error, details: {} }).success
    ).toBe(false)
  })
})
