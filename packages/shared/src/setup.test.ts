import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  MAX_SETUP_SLOTS,
  matchFormatSchema,
  saveSetupRequestSchema,
  setupSchema,
  vestAlreadyTakenErrorSchema,
} from "./setup.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "0")}`

const TEAM_A = idOf(1)
const TEAM_B = idOf(2)
const firstMatch = { teamAId: TEAM_A, teamBId: TEAM_B }
const blue = { teamId: TEAM_A, name: "Azul", hex: "#2F6FD6" }
const request = { goalkeepers: [], firstMatch }

const player = {
  id: idOf(10),
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "goalkeeper",
  type: "regular",
  elo: 1287,
  isMe: false,
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("matchFormatSchema (RN-241)", () => {
  it("has the short matches and the single one", () => {
    expect(matchFormatSchema.options).toEqual(["short", "single"])
  })
})

describe("saveSetupRequestSchema (UC-10)", () => {
  it("changes no vest by default", () => {
    expect(saveSetupRequestSchema.parse(request).vests).toEqual([])
  })

  it("is for short matches when the format does not come (RN-241)", () => {
    expect(saveSetupRequestSchema.parse(request).matchFormat).toBe("short")
  })

  it("accepts a single match, and no other format", () => {
    const single = { ...request, matchFormat: "single" }

    expect(saveSetupRequestSchema.parse(single).matchFormat).toBe("single")
    expect(
      issuesOf(saveSetupRequestSchema, { ...request, matchFormat: "long" })
    ).toEqual([["matchFormat", "Escolha uma das opções."]])
  })

  it("accepts the vests, the goalkeepers and the match, in a single spelling", () => {
    const parsed = saveSetupRequestSchema.parse({
      vests: [
        { teamId: TEAM_A.toUpperCase(), name: " Azul ", hex: "#2f6fd6" },
        { teamId: TEAM_B, name: "Lima", hex: "#AADD00", addToVenue: true },
      ],
      goalkeepers: [
        { slot: { side: "a" }, playerId: idOf(10).toUpperCase() },
        {
          slot: { teamId: TEAM_B.toUpperCase() },
          playerId: idOf(11),
          replacementPlayerId: idOf(12),
        },
      ],
      firstMatch: { teamAId: TEAM_A.toUpperCase(), teamBId: TEAM_B },
    })

    expect(parsed).toEqual({
      vests: [
        { ...blue, addToVenue: false },
        { teamId: TEAM_B, name: "Lima", hex: "#AADD00", addToVenue: true },
      ],
      goalkeepers: [
        { slot: { side: "a" }, playerId: idOf(10) },
        {
          slot: { teamId: TEAM_B },
          playerId: idOf(11),
          replacementPlayerId: idOf(12),
        },
      ],
      firstMatch,
      matchFormat: "short",
    })
  })

  it.each([
    [{ goalkeepers: undefined }, "goalkeepers", "Goleiros inválidos."],
    [{ goalkeepers: "all" }, "goalkeepers", "Goleiros inválidos."],
    [{ goalkeepers: [null] }, "goalkeepers.0", "Goleiros inválidos."],
    [
      { goalkeepers: [{ slot: {}, playerId: idOf(10) }] },
      "goalkeepers.0.slot",
      "Escolha um lado ou um time.",
    ],
    [
      {
        goalkeepers: [
          { slot: { side: "a", teamId: TEAM_A }, playerId: idOf(10) },
        ],
      },
      "goalkeepers.0.slot",
      "Escolha um lado ou um time.",
    ],
    [
      { goalkeepers: [{ slot: { side: "a" }, playerId: "1" }] },
      "goalkeepers.0.playerId",
      "Jogador inválido.",
    ],
    [
      {
        goalkeepers: [
          {
            slot: { side: "a" },
            playerId: idOf(10),
            replacementPlayerId: null,
          },
        ],
      },
      "goalkeepers.0.replacementPlayerId",
      "Jogador inválido.",
    ],
    [{ vests: null }, "vests", "Cores inválidas."],
    [{ vests: [null] }, "vests.0", "Cores inválidas."],
    [{ vests: [{ ...blue, teamId: "1" }] }, "vests.0.teamId", "Time inválido."],
    [
      { vests: [{ ...blue, name: "\u200b" }] },
      "vests.0.name",
      "Dá um nome para a cor.",
    ],
    [
      { vests: [{ ...blue, name: "a".repeat(61) }] },
      "vests.0.name",
      "O nome da cor vai até 60 caracteres.",
    ],
    [
      { vests: [{ ...blue, hex: "blue" }] },
      "vests.0.hex",
      "Escolha uma cor válida.",
    ],
    [
      { vests: [{ ...blue, addToVenue: "yes" }] },
      "vests.0.addToVenue",
      "Diga se a cor vai para a quadra.",
    ],
    [
      { firstMatch: undefined },
      "firstMatch",
      "Escolha os times da 1ª partida.",
    ],
    [
      { firstMatch: { teamAId: "1", teamBId: TEAM_B } },
      "firstMatch.teamAId",
      "Time inválido.",
    ],
    [
      { firstMatch: { teamAId: TEAM_A, teamBId: TEAM_A.toUpperCase() } },
      "firstMatch.teamBId",
      "Escolha dois times diferentes.",
    ],
  ])("refuses %j", (change, field, message) => {
    expect(issuesOf(saveSetupRequestSchema, { ...request, ...change })).toEqual(
      [[field, message]]
    )
  })

  it("answers a list over the limit with a single error, whatever its items", () => {
    const junk = Array.from({ length: MAX_SETUP_SLOTS + 1 }, () => "x")

    expect(
      issuesOf(saveSetupRequestSchema, {
        ...request,
        vests: junk,
        goalkeepers: junk,
      })
    ).toEqual([
      ["vests", "São no máximo 6 times."],
      ["goalkeepers", "São no máximo 6 goleiros."],
    ])
  })

  it("refuses two colors for the same team", () => {
    const vests = [
      blue,
      { ...blue, teamId: TEAM_A.toUpperCase(), name: "Lima" },
    ]

    expect(issuesOf(saveSetupRequestSchema, { ...request, vests })).toEqual([
      ["vests.1.teamId", "Este time está repetido."],
    ])
  })

  it.each([
    [{ side: "a" }, { side: "a" }],
    [{ teamId: TEAM_A }, { teamId: TEAM_A.toUpperCase() }],
  ])("refuses two goalkeepers for %j", (slot, sameSlot) => {
    const goalkeepers = [
      { slot, playerId: idOf(10) },
      { slot: sameSlot, playerId: idOf(11) },
    ]

    expect(
      issuesOf(saveSetupRequestSchema, { ...request, goalkeepers })
    ).toEqual([["goalkeepers.1.slot", "Este gol já tem goleiro."]])
  })

  it.each([
    ["in two goals", idOf(10), undefined, "goalkeepers.1.playerId"],
    [
      "in the goal and in the line",
      idOf(11),
      idOf(10),
      "goalkeepers.1.replacementPlayerId",
    ],
  ])("refuses a player %s", (_where, playerId, replacementPlayerId, field) => {
    const goalkeepers = [
      { slot: { side: "a" }, playerId: idOf(10) },
      { slot: { side: "b" }, playerId, replacementPlayerId },
    ]

    expect(
      issuesOf(saveSetupRequestSchema, { ...request, goalkeepers })
    ).toEqual([[field, "Este jogador está repetido."]])
  })
})

describe("setupSchema (RN-050, RN-053)", () => {
  const setup = {
    vestSet: [{ name: "Azul", hex: "#2F6FD6", isDefault: true }],
    goalkeepers: [
      { slot: { side: "a" }, player, replacement: null, isImprovised: false },
    ],
    missingGoalkeepers: [
      {
        slot: { teamId: TEAM_B },
        fallbacks: {
          guestIds: [idOf(11)],
          fieldPlayerIds: [idOf(12)],
          replacementIds: [idOf(13)],
        },
      },
    ],
    availableGoalkeepers: [player],
    firstMatch,
  }

  it("accepts a setup, also before the first match is chosen", () => {
    expect(setupSchema.parse(setup)).toEqual(setup)
    expect(setupSchema.parse({ ...setup, firstMatch: null }).firstMatch).toBe(
      null
    )
  })

  it("drops the attributes and the account of a player (RN-216)", () => {
    const leaking = { ...player, skill: "high", pace: "fast", userId: "pedro" }

    expect(
      setupSchema.parse({
        ...setup,
        goalkeepers: [{ ...setup.goalkeepers[0], player: leaking }],
        availableGoalkeepers: [leaking],
      })
    ).toEqual(setup)
  })
})

describe("vestAlreadyTakenErrorSchema (RN-048)", () => {
  it("carries the name of the team that has the color", () => {
    const error = {
      code: "vest_already_taken",
      message: "Essa cor já é do Time Preto.",
      details: { teamName: "Time Preto" },
    }

    expect(vestAlreadyTakenErrorSchema.parse(error)).toEqual(error)
    expect(
      vestAlreadyTakenErrorSchema.safeParse({ ...error, details: {} }).success
    ).toBe(false)
  })
})
