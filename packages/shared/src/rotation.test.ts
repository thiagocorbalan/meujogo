import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  formTeamRequestSchema,
  nextMatchQuerySchema,
  nextMatchSchema,
  queueTeamRequestSchema,
  rotationRequestSchema,
  tiebreakRequestSchema,
} from "./rotation.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "0")}`

const teamOf = (number: number) => ({
  id: idOf(number),
  name: "Time Azul",
  colorName: "Azul",
  colorHex: "#2F6FD6",
})

const player = {
  id: idOf(10),
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1287,
  isMe: false,
}

const leaving = {
  step: "leaving",
  lastMatchId: idOf(20),
  suggestion: { teamA: teamOf(1), teamB: teamOf(2), reason: "same_teams" },
  waitingTeams: [],
  queue: [player],
  rotation: {
    team: teamOf(2),
    canChangeTeam: false,
    entering: [player],
    leavingCount: 1,
    canLeave: [{ ...player, id: idOf(11) }],
  },
  newTeam: {
    position: 3,
    vest: { name: "Preto", hex: "#1C1426" },
    vestSet: [{ name: "Preto", hex: "#1C1426", isDefault: true }],
    players: [player],
  },
  missingGoalkeeperSlots: [{ side: "a" }],
  goals: {
    goalkeepers: [
      {
        slot: { side: "b" },
        player,
        replacement: null,
        isImprovised: false,
      },
    ],
    missingGoalkeepers: [
      {
        slot: { side: "a" },
        fallbacks: {
          guestIds: [idOf(12)],
          fieldPlayerIds: [],
          replacementIds: [],
        },
      },
    ],
    availableGoalkeepers: [],
  },
  changeoverEndsAt: "2026-12-29T23:12:00.000Z",
  serverNow: "2026-12-29T23:11:00.000Z",
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("nextMatchSchema", () => {
  it("accepts what is awaited, and a session where nothing is", () => {
    expect(nextMatchSchema.parse(leaving)).toEqual(leaving)
    const playing = {
      ...leaving,
      step: null,
      lastMatchId: null,
      suggestion: null,
      rotation: null,
      newTeam: null,
      goals: null,
      changeoverEndsAt: null,
    }
    expect(nextMatchSchema.parse(playing)).toEqual(playing)
  })

  it("drops the attributes and the account of who is in the queue (RN-216)", () => {
    const queue = [{ ...player, skill: "high", userId: "pedro" }]
    expect(nextMatchSchema.parse({ ...leaving, queue })).toEqual(leaving)
  })
})

describe("nextMatchQuerySchema", () => {
  it("takes the two teams, in one spelling, or none", () => {
    const teams = { teamAId: idOf(1), teamBId: idOf(2) }
    expect(nextMatchQuerySchema.parse({})).toEqual({})
    expect(nextMatchQuerySchema.parse(teams)).toEqual(teams)
  })

  it.each([
    [{ teamAId: idOf(1) }, "Time inválido."],
    [{ teamAId: idOf(1), teamBId: idOf(1) }, "Escolha dois times diferentes."],
  ])("refuses %j", (query, text) => {
    expect(issuesOf(nextMatchQuerySchema, query)).toEqual([["teamBId", text]])
  })
})

describe("the choices between two matches", () => {
  it("compares ids in one spelling", () => {
    const id = "3F0C2B1E-8A4D-4C6F-9B7E-000000000001"
    const advance = { action: "advance", endedAt: "2026-12-29T23:10:00.123Z" }
    expect(tiebreakRequestSchema.parse({ ...advance, teamId: id })).toEqual({
      ...advance,
      teamId: idOf(1),
    })
    expect(
      queueTeamRequestSchema.parse({ teamId: id, currentTeamId: id })
    ).toEqual({ teamId: idOf(1), currentTeamId: idOf(1) })
    expect(
      issuesOf(rotationRequestSchema, {
        leavingPlayerIds: [id, idOf(1)],
        enteringPlayerIds: [idOf(2)],
      })
    ).toEqual([["leavingPlayerIds.1", "Este jogador está repetido."]])
  })

  it("asks who stays, or the cancel", () => {
    const cancel = { action: "cancel", endedAt: "2026-12-29T23:10:00.123Z" }
    expect(tiebreakRequestSchema.parse(cancel)).toEqual(cancel)
    expect(issuesOf(tiebreakRequestSchema, {})).toEqual([
      ["action", "Escolha quem fica ou cancele."],
    ])
    const { endedAt } = cancel
    expect(
      issuesOf(tiebreakRequestSchema, { action: "advance", endedAt })
    ).toEqual([["teamId", "Time inválido."]])
  })

  it.each([{ action: "advance", teamId: idOf(1) }, { action: "cancel" }])(
    "asks which end $action is about",
    (choice) => {
      for (const endedAt of [undefined, "ontem"]) {
        expect(issuesOf(tiebreakRequestSchema, { ...choice, endedAt })).toEqual(
          [["endedAt", "Fim da partida inválido."]]
        )
      }
    }
  )

  it.each([
    [undefined, "Escolha quem sai."],
    [[], "Escolha quem sai."],
    [Array(5000).fill("junk"), "São no máximo 11 jogadores."],
  ])(
    "refuses a list of who leaves that is not one",
    (leavingPlayerIds, text) => {
      const enteringPlayerIds = [idOf(2)]
      expect(
        issuesOf(rotationRequestSchema, { leavingPlayerIds, enteringPlayerIds })
      ).toEqual([["leavingPlayerIds", text]])
    }
  )
})

describe("what the person saw", () => {
  const vest = { name: "Lima", hex: "#AADD00" }

  it.each([
    [undefined, "enteringPlayerIds", "Quem entra é inválido."],
    [[], "enteringPlayerIds", "Quem entra é inválido."],
    [
      Array(5000).fill("junk"),
      "enteringPlayerIds",
      "São no máximo 11 jogadores.",
    ],
    [["junk"], "enteringPlayerIds.0", "Jogador inválido."],
    [[idOf(2), idOf(2)], "enteringPlayerIds.1", "Este jogador está repetido."],
  ])("refuses a list of who enters that is not one", (entering, path, text) => {
    const leavingPlayerIds = [idOf(1)]
    for (const [schema, request] of [
      [rotationRequestSchema, { leavingPlayerIds }],
      [formTeamRequestSchema, { vest, position: 3 }],
    ] as const) {
      expect(
        issuesOf(schema, { ...request, enteringPlayerIds: entering })
      ).toEqual([[path, text]])
    }
  })

  it("takes no team as chosen, but not a request that does not tell it", () => {
    const teamId = idOf(1)
    const none = { teamId, currentTeamId: null }
    expect(queueTeamRequestSchema.parse(none)).toEqual(none)
    expect(issuesOf(queueTeamRequestSchema, { teamId })).toEqual([
      ["currentTeamId", "Time inválido."],
    ])
  })
})

describe("formTeamRequestSchema", () => {
  it("takes the color as the setup does", () => {
    expect(
      formTeamRequestSchema.parse({
        position: 3,
        vest: { name: " Lima ", hex: "#aadd00" },
        enteringPlayerIds: [idOf(1)],
      }).vest
    ).toEqual({ name: "Lima", hex: "#AADD00" })
  })

  it.each([2, 7, 3.5, undefined])("refuses the position %s", (position) => {
    const vest = { name: "Lima", hex: "#AADD00" }
    expect(
      issuesOf(formTeamRequestSchema, {
        vest,
        position,
        enteringPlayerIds: [idOf(1)],
      })
    ).toEqual([["position", "Time novo inválido."]])
  })
})
