import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  matchEventSchema,
  matchEventTypeSchema,
  recordEventRequestSchema,
  scoreSchema,
  setAssistRequestSchema,
} from "./match-events.ts"
import { MAX_PAUSES, MAX_PLAYED_SECONDS } from "./played-seconds.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "a")}`

const EVENT = idOf(1)
const PLAYER = idOf(2)
const ASSISTANT = idOf(3)
const PAUSE = idOf(5)

const goal = {
  type: "goal",
  clientEventId: EVENT,
  playedS: 60,
  seenPauses: [PAUSE],
  playerId: PLAYER,
  isPenalty: false,
}
const ownGoal = {
  type: "own_goal",
  clientEventId: EVENT,
  playedS: 60,
  seenPauses: [PAUSE],
  playerId: PLAYER,
}
const missedPenalty = { ...ownGoal, type: "missed_penalty", result: "saved" }

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("matchEventTypeSchema", () => {
  it("has the events of the spec", () => {
    expect(matchEventTypeSchema.options).toEqual([
      "goal",
      "own_goal",
      "missed_penalty",
      "substitution",
      "goalkeeper_change",
      "injury",
    ])
  })
})

describe("recordEventRequestSchema", () => {
  it.each([
    goal,
    { ...goal, isPenalty: true },
    { ...goal, assistPlayerId: ASSISTANT },
    ownGoal,
    missedPenalty,
    { ...missedPenalty, result: "off_target" },
  ])("accepts %j", (request) => {
    expect(recordEventRequestSchema.parse(request)).toEqual(request)
  })

  it("has a single spelling per id", () => {
    const request = {
      ...goal,
      clientEventId: EVENT.toUpperCase(),
      playerId: PLAYER.toUpperCase(),
      assistPlayerId: ASSISTANT.toUpperCase(),
      seenPauses: [PAUSE.toUpperCase()],
    }
    expect(recordEventRequestSchema.parse(request)).toEqual({
      ...goal,
      assistPlayerId: ASSISTANT,
    })
  })

  it("drops what is not of that type", () => {
    const extra = { assistPlayerId: ASSISTANT, isPenalty: true, teamId: EVENT }
    expect(recordEventRequestSchema.parse({ ...ownGoal, ...extra })).toEqual(
      ownGoal
    )
  })

  it.each(["substitution", "assist", undefined, null])(
    "refuses %j as the type",
    (type) => {
      expect(issuesOf(recordEventRequestSchema, { ...goal, type })).toEqual([
        ["type", "Lance inválido."],
      ])
    }
  )

  it.each([goal, ownGoal, missedPenalty])(
    "says what is wrong in the common fields of a $type",
    (request) => {
      const wrong = { clientEventId: "1", playedS: -1, playerId: null }
      expect(
        issuesOf(recordEventRequestSchema, { ...request, ...wrong })
      ).toEqual([
        ["clientEventId", "Lance inválido."],
        ["playedS", "Tempo de jogo inválido."],
        ["playerId", "Jogador inválido."],
      ])
    }
  )

  it.each([1.5, MAX_PLAYED_SECONDS + 1, "60", undefined])(
    "refuses %j as the second",
    (playedS) => {
      expect(
        recordEventRequestSchema.safeParse({ ...goal, playedS }).success
      ).toBe(false)
    }
  )

  it("takes from no pause to as many as a match can have", () => {
    for (const seenPauses of [[], Array(MAX_PAUSES).fill(PAUSE)]) {
      const request = { ...goal, seenPauses }
      expect(recordEventRequestSchema.parse(request)).toEqual(request)
    }
  })

  it.each([
    ["seenPauses", undefined],
    ["seenPauses", PAUSE],
    ["seenPauses", Array(MAX_PAUSES + 1).fill(PAUSE)],
    ["seenPauses.1", [PAUSE, "1"]],
    ["seenPauses.0", [null]],
  ])("refuses in %s what is not a list of pauses", (path, seenPauses) => {
    for (const request of [goal, ownGoal, missedPenalty]) {
      expect(
        issuesOf(recordEventRequestSchema, { ...request, seenPauses })
      ).toEqual([[path, "Pausa inválida."]])
    }
  })

  it("says what is wrong in the fields of a single type", () => {
    expect(
      issuesOf(recordEventRequestSchema, {
        ...goal,
        isPenalty: undefined,
        assistPlayerId: "bia",
      })
    ).toEqual([
      ["isPenalty", "Diga se o gol foi de pênalti."],
      ["assistPlayerId", "Jogador inválido."],
    ])
    expect(
      issuesOf(recordEventRequestSchema, { ...missedPenalty, result: "goal" })
    ).toEqual([["result", "Escolha o resultado do pênalti."]])
  })
})

describe("setAssistRequestSchema", () => {
  it("has a single spelling per id", () => {
    expect(
      setAssistRequestSchema.parse({ assistPlayerId: ASSISTANT.toUpperCase() })
    ).toEqual({ assistPlayerId: ASSISTANT })
  })

  it("refuses a request without the player", () => {
    expect(issuesOf(setAssistRequestSchema, {})).toEqual([
      ["assistPlayerId", "Jogador inválido."],
    ])
  })
})

describe("matchEventSchema", () => {
  const recorded = {
    id: EVENT,
    minuteS: 60,
    teamId: idOf(4),
    playerId: PLAYER,
    relatedPlayerId: null,
    recordedByMe: true,
  }

  it.each([
    { ...recorded, type: "goal", isPenalty: false, relatedPlayerId: ASSISTANT },
    { ...recorded, type: "goal", isPenalty: true, minuteS: null },
    { ...recorded, type: "own_goal" },
    { ...recorded, type: "missed_penalty", result: "off_target" },
    { ...recorded, type: "injury" },
    {
      ...{ ...recorded, type: "substitution", relatedPlayerId: ASSISTANT },
      ...{ reason: "fatigue", isTemporary: true },
    },
    {
      ...{ ...recorded, type: "goalkeeper_change", minuteS: null },
      ...{ slot: { side: "a" }, replacementPlayerId: null },
      isBetweenMatches: true,
    },
  ])("accepts %j", (event) => {
    expect(matchEventSchema.parse(event)).toEqual(event)
  })

  it("does not tell who recorded it, nor that it was voided", () => {
    const event = { ...recorded, type: "own_goal" }
    const leaking = { ...event, recordedBy: "mila", isVoided: false }
    expect(matchEventSchema.parse(leaking)).toEqual(event)
  })

  it.each([
    { type: "own_goal", relatedPlayerId: ASSISTANT },
    { type: "own_goal", minuteS: -1 },
    { type: "own_goal", recordedByMe: undefined },
    { type: "goal" },
    { type: "missed_penalty" },
    { type: "substitution", reason: "none", isTemporary: true },
    { type: "goalkeeper_change" },
  ])("refuses %j", (change) => {
    expect(matchEventSchema.safeParse({ ...recorded, ...change }).success).toBe(
      false
    )
  })
})

describe("scoreSchema", () => {
  it("has the goals of each side", () => {
    expect(scoreSchema.parse({ a: 2, b: 0 })).toEqual({ a: 2, b: 0 })
    for (const score of [{ a: 1 }, { a: -1, b: 0 }, { a: 0.5, b: 0 }]) {
      expect(scoreSchema.safeParse(score).success).toBe(false)
    }
  })
})
