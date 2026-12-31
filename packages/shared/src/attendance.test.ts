import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  attendanceResponseSchema,
  attendanceStatusSchema,
  goalkeeperLimitReachedErrorSchema,
  myAnswerRequestSchema,
  promoteRequestSchema,
  setAttendanceRequestSchema,
} from "./attendance.ts"

const PLAYER_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"
const TEAM_ID = "3f0c2b1e-8a4d-4c6f-9b7e-00000000000a"
const OPTION_REQUIRED = "Escolha uma das opções."

const player = {
  id: PLAYER_ID,
  name: "Pedro Souza",
  nickname: "Pedrinho",
  avatarUrl: "https://api.test/uploads/p.webp",
  position: "outfield",
  type: "regular",
  elo: 1287,
  status: "queued",
  queuePosition: 1,
  teamId: null,
  isActive: true,
  isMe: true,
}

const response = {
  players: [player],
  counter: {
    outfieldConfirmed: 7,
    teamCount: 1,
    missingForNextTeam: 1,
    missingForDraw: 1,
    goalkeepersConfirmed: 2,
    goalkeeperLimit: 2,
  },
  openSpots: [
    {
      team: {
        id: TEAM_ID,
        name: "Time Amarelo",
        colorName: "Amarelo",
        colorHex: "#FFD400",
      },
      suggestedPlayerId: PLAYER_ID,
    },
  ],
  me: {
    playerId: PLAYER_ID,
    answers: ["not_going", "injured"],
    answerDeadline: "2026-12-29T22:45:00.000Z",
  },
  serverNow: "2026-12-29T20:00:00.000Z",
}

function messagesOf(schema: z.ZodType, value: unknown) {
  return schema.safeParse(value).error?.issues.map(({ message }) => message)
}

describe("attendanceStatusSchema (RN-032)", () => {
  it("has the four answers, and no response is not one of them", () => {
    expect(attendanceStatusSchema.options).toEqual([
      "confirmed",
      "queued",
      "injured",
      "declined",
    ])
  })
})

describe("attendanceResponseSchema", () => {
  it.each([undefined, null, -1])(
    "refuses %s missing for a draw",
    (missingForDraw) => {
      const counter = { ...response.counter, missingForDraw }

      expect(
        attendanceResponseSchema.safeParse({ ...response, counter }).success
      ).toBe(false)
    }
  )

  it("accepts the list, the counter, the open spots and what I can do", () => {
    expect(attendanceResponseSchema.parse(response)).toEqual(response)
  })

  it("accepts who did not answer, a reader without a player and no limits", () => {
    const empty = {
      ...response,
      players: [
        {
          ...player,
          nickname: null,
          avatarUrl: null,
          status: null,
          queuePosition: null,
        },
      ],
      counter: {
        ...response.counter,
        missingForNextTeam: null,
        goalkeeperLimit: null,
      },
      openSpots: [{ ...response.openSpots[0], suggestedPlayerId: null }],
      me: null,
    }

    expect(attendanceResponseSchema.parse(empty)).toEqual(empty)
  })

  it("drops the attributes and the account of a player (RN-216)", () => {
    const leaking = {
      ...player,
      skill: "high",
      pace: "fast",
      fieldPosition: "attack",
      userId: "pedro",
      email: "pedro@example.com",
    }

    expect(
      attendanceResponseSchema.parse({ ...response, players: [leaking] })
    ).toEqual(response)
  })

  it.each([
    { status: "no_response" },
    { queuePosition: 0 },
    { status: undefined },
    { teamId: "1" },
    { isActive: undefined },
  ])("refuses a player with %j", (change) => {
    expect(
      attendanceResponseSchema.safeParse({
        ...response,
        players: [{ ...player, ...change }],
      }).success
    ).toBe(false)
  })
})

describe("myAnswerRequestSchema", () => {
  it.each(["going", "not_going", "injured", "recovered"])(
    "accepts %s",
    (answer) => {
      expect(myAnswerRequestSchema.parse({ answer })).toEqual({ answer })
    }
  )

  it("keeps only the answer: nothing in the body says who is answering", () => {
    expect(
      myAnswerRequestSchema.parse({
        answer: "going",
        playerId: PLAYER_ID,
        userId: "ana",
        role: "admin",
      })
    ).toEqual({ answer: "going" })
  })

  it.each([undefined, null, "", "confirmed", "queued", ["going"], 1])(
    "refuses the answer %j",
    (answer) => {
      expect(messagesOf(myAnswerRequestSchema, { answer })).toEqual([
        OPTION_REQUIRED,
      ])
    }
  )
})

describe("setAttendanceRequestSchema", () => {
  it("accepts the four states and drops the rest", () => {
    for (const status of attendanceStatusSchema.options) {
      expect(
        setAttendanceRequestSchema.parse({ status, queuePosition: 1 })
      ).toEqual({ status })
    }
  })

  it.each([undefined, null, "no_response", "going"])(
    "refuses the state %j",
    (status) => {
      expect(messagesOf(setAttendanceRequestSchema, { status })).toEqual([
        OPTION_REQUIRED,
      ])
    }
  )
})

describe("promoteRequestSchema", () => {
  it("accepts a player and a team, in a single spelling", () => {
    expect(
      promoteRequestSchema.parse({
        playerId: PLAYER_ID.toUpperCase(),
        teamId: TEAM_ID.toUpperCase(),
        position: 1,
      })
    ).toEqual({ playerId: PLAYER_ID, teamId: TEAM_ID })
  })

  it.each([
    [{ teamId: TEAM_ID }, "Jogador inválido."],
    [{ playerId: "1", teamId: TEAM_ID }, "Jogador inválido."],
    [{ playerId: PLAYER_ID }, "Time inválido."],
    [{ playerId: PLAYER_ID, teamId: null }, "Time inválido."],
  ])("refuses %j", (request, message) => {
    expect(messagesOf(promoteRequestSchema, request)).toEqual([message])
  })
})

describe("goalkeeperLimitReachedErrorSchema (RN-036)", () => {
  it("carries the limit", () => {
    const error = {
      code: "goalkeeper_limit_reached",
      message: "Máximo de 2 goleiros.",
      details: { limit: 2 },
    }

    expect(goalkeeperLimitReachedErrorSchema.parse(error)).toEqual(error)
    expect(
      goalkeeperLimitReachedErrorSchema.safeParse({ ...error, details: {} })
        .success
    ).toBe(false)
  })
})
