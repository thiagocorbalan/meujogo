import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  correctEventRequestSchema,
  lateGoalRequestSchema,
  undoEventQuerySchema,
} from "./match-events.ts"
import { MAX_PLAYED_SECONDS } from "./played-seconds.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "a")}`

const EVENT = idOf(1)
const PLAYER = idOf(2)
const ASSISTANT = idOf(3)

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("undoEventQuerySchema (RN-073)", () => {
  it("has a single spelling for the id of the event", () => {
    expect(
      undoEventQuerySchema.parse({ clientEventId: EVENT.toUpperCase() })
    ).toEqual({ clientEventId: EVENT })
  })

  it.each([{}, { clientEventId: "last" }, { clientEventId: [EVENT, EVENT] }])(
    "refuses %j",
    (query) => {
      expect(issuesOf(undoEventQuerySchema, query)).toEqual([
        ["clientEventId", "Lance inválido."],
      ])
    }
  )
})

describe("correctEventRequestSchema (RN-068)", () => {
  const goal = {
    type: "goal",
    clientEventId: EVENT,
    playerId: PLAYER,
    isPenalty: false,
    assistPlayerId: ASSISTANT,
  }
  const ownGoal = { type: "own_goal", clientEventId: EVENT, playerId: PLAYER }
  const missed = { ...ownGoal, type: "missed_penalty", result: "saved" }

  it("accepts each type as it has to be, with a single spelling per id", () => {
    for (const request of [
      goal,
      { ...goal, assistPlayerId: null },
      ownGoal,
      missed,
    ]) {
      expect(correctEventRequestSchema.parse(request)).toEqual(request)
    }
    expect(
      correctEventRequestSchema.parse({
        ...goal,
        clientEventId: EVENT.toUpperCase(),
        assistPlayerId: ASSISTANT.toUpperCase(),
      })
    ).toEqual(goal)
  })

  it("does not take a minute, which stays the one of the event", () => {
    expect(
      correctEventRequestSchema.parse({ ...ownGoal, minuteS: 10 })
    ).toEqual(ownGoal)
  })

  it("tells an assist that was not touched from one that was taken away", () => {
    const untouched = { ...ownGoal, type: "goal", isPenalty: false }
    expect(correctEventRequestSchema.parse(untouched)).toEqual(untouched)
    expect(
      issuesOf(correctEventRequestSchema, { ...goal, assistPlayerId: "" })
    ).toEqual([["assistPlayerId", "Jogador inválido."]])
  })

  it.each([
    [{ ...goal, type: "injury" }, "type", "Lance inválido."],
    [{ ...goal, clientEventId: "1" }, "clientEventId", "Lance inválido."],
    [{ ...ownGoal, playerId: null }, "playerId", "Jogador inválido."],
    [
      { ...missed, result: "goal" },
      "result",
      "Escolha o resultado do pênalti.",
    ],
    [
      { ...goal, isPenalty: undefined },
      "isPenalty",
      "Diga se o gol foi de pênalti.",
    ],
  ])("refuses %j", (request, field, text) => {
    expect(issuesOf(correctEventRequestSchema, request)).toEqual([
      [field, text],
    ])
  })
})

describe("lateGoalRequestSchema (UC-15 A1)", () => {
  const goal = {
    clientEventId: EVENT,
    playerId: PLAYER,
    assistPlayerId: ASSISTANT,
    isPenalty: false,
    isOwnGoal: false,
  }

  it("accepts a goal with and without a minute, from zero to a day", () => {
    expect(lateGoalRequestSchema.parse(goal)).toEqual(goal)
    for (const minuteS of [0, MAX_PLAYED_SECONDS]) {
      const withMinute = { ...goal, minuteS }
      expect(lateGoalRequestSchema.parse(withMinute)).toEqual(withMinute)
    }
  })

  it.each([-1, 1.5, MAX_PLAYED_SECONDS + 1, "60"])(
    "refuses %j as the minute",
    (minuteS) => {
      expect(issuesOf(lateGoalRequestSchema, { ...goal, minuteS })).toEqual([
        ["minuteS", "O minuto não pode passar do tempo jogado."],
      ])
    }
  )

  it("refuses an own goal of a penalty or with an assist", () => {
    const ownGoal = { ...goal, isOwnGoal: true }
    expect(
      issuesOf(lateGoalRequestSchema, { ...ownGoal, isPenalty: true })
    ).toEqual([
      ["isPenalty", "Gol contra não é de pênalti."],
      ["assistPlayerId", "Gol contra não tem assistência."],
    ])
    const alone = { ...ownGoal, assistPlayerId: null }
    expect(lateGoalRequestSchema.parse(alone)).toEqual(alone)
  })

  it("refuses a goal that does not say what it was", () => {
    expect(
      issuesOf(lateGoalRequestSchema, { clientEventId: EVENT })?.map(
        ([field]) => field
      )
    ).toEqual(["playerId", "assistPlayerId", "isPenalty", "isOwnGoal"])
  })
})
