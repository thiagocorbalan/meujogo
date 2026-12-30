import { describe, expect, it } from "vitest"
import type { z } from "zod"
import {
  MAX_DRAW_QUEUE,
  MAX_DRAW_TEAMS,
  MAX_DRAW_TEAM_PLAYERS,
  drawPreviewRequestSchema,
  drawPreviewResponseSchema,
  notEnoughPlayersErrorSchema,
  saveDrawRequestSchema,
} from "./draw.ts"

const idOf = (number: number) =>
  `3f0c2b1e-8a4d-4c6f-9b7e-${String(number).padStart(12, "0")}`
const ids = (amount: number, first = 1) =>
  Array.from({ length: amount }, (_, index) => idOf(first + index))

const player = {
  id: idOf(1),
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1287,
  isMe: true,
}

const summary = {
  averageElo: 1238.5,
  goalsPerMatch: 1.4,
  attributes: {
    positions: { defense: 1, midfield: 2, attack: 1 },
    skill: 8,
    pace: 7,
  },
}

const preview = {
  teams: [
    {
      name: "Time Amarelo",
      colorName: "Amarelo",
      colorHex: "#F2C200",
      players: [player],
      summary,
    },
  ],
  queue: [{ ...player, id: idOf(2), isMe: false }],
  repeated: false,
  saveRefusal: null,
  attendanceVersion: "abc",
}

const saved = {
  teams: [ids(3), ids(3, 4)],
  queue: ids(1, 7),
  attendanceVersion: "abc",
}

function issuesOf(schema: z.ZodType, value: unknown) {
  return schema
    .safeParse(value)
    .error?.issues.map(({ path, message }) => [path.join("."), message])
}

describe("drawPreviewRequestSchema", () => {
  it("asks for a draw with nothing to avoid by default", () => {
    expect(drawPreviewRequestSchema.parse({ mode: "balanced" })).toEqual({
      mode: "balanced",
      teams: [],
      queue: [],
      keepTeams: false,
    })
  })

  it("accepts the teams on the screen, of any size, in a single spelling", () => {
    const request = {
      mode: "random",
      teams: [[idOf(1)], []],
      queue: [idOf(2)],
      keepTeams: true,
      attendanceVersion: "abc",
    }

    expect(
      drawPreviewRequestSchema.parse({
        ...request,
        teams: [[idOf(1).toUpperCase()], []],
      })
    ).toEqual(request)
  })

  it.each([
    [{}, "mode"],
    [{ mode: "other" }, "mode"],
    [{ mode: "random", keepTeams: "yes" }, "keepTeams"],
    [{ mode: "random", teams: "all" }, "teams"],
    [{ mode: "random", teams: ["1"] }, "teams.0"],
    [{ mode: "random", teams: [["1"]] }, "teams.0.0"],
    [{ mode: "random", queue: [null] }, "queue.0"],
    [{ mode: "random", attendanceVersion: null }, "attendanceVersion"],
    [{ mode: "random", attendanceVersion: "" }, "attendanceVersion"],
    [
      { mode: "random", attendanceVersion: "a".repeat(101) },
      "attendanceVersion",
    ],
  ])("refuses %j", (request, field) => {
    expect(
      issuesOf(drawPreviewRequestSchema, request)?.map(([path]) => path)
    ).toEqual([field])
  })
})

describe("saveDrawRequestSchema", () => {
  it("accepts the teams, the queue and the version", () => {
    expect(saveDrawRequestSchema.parse(saved)).toEqual(saved)
  })

  it.each([
    [{ teams: undefined }, "teams"],
    [{ teams: [ids(3)] }, "teams"],
    [{ queue: undefined }, "queue"],
    [{ attendanceVersion: undefined }, "attendanceVersion"],
    [{ attendanceVersion: "" }, "attendanceVersion"],
    [{ attendanceVersion: "a".repeat(101) }, "attendanceVersion"],
  ])("refuses %j", (change, field) => {
    expect(
      issuesOf(saveDrawRequestSchema, { ...saved, ...change })?.map(
        ([path]) => path
      )
    ).toEqual([field])
  })
})

describe.each([
  ["drawPreviewRequestSchema", drawPreviewRequestSchema],
  ["saveDrawRequestSchema", saveDrawRequestSchema],
])("the lists of %s", (_name, schema) => {
  const request = { ...saved, mode: "balanced" }

  it("accept the largest draw", () => {
    const largest = {
      ...request,
      teams: Array.from({ length: MAX_DRAW_TEAMS }, (_, index) =>
        ids(MAX_DRAW_TEAM_PLAYERS, 1000 * (index + 1))
      ),
      queue: ids(MAX_DRAW_QUEUE, 9000),
    }

    expect(schema.safeParse(largest).success).toBe(true)
  })

  it("answer a list over the limit with a single error, whatever its items", () => {
    const junk = (length: number) => Array.from({ length }, () => "x")

    expect(
      issuesOf(schema, { ...request, teams: junk(MAX_DRAW_TEAMS + 1) })
    ).toEqual([["teams", "São no máximo 6 times."]])
    expect(
      issuesOf(schema, {
        ...request,
        teams: [ids(3), junk(MAX_DRAW_TEAM_PLAYERS + 1)],
      })
    ).toEqual([["teams.1", "São no máximo 40 jogadores por time."]])
    expect(
      issuesOf(schema, { ...request, queue: junk(MAX_DRAW_QUEUE + 1) })
    ).toEqual([["queue", "São no máximo 200 jogadores na fila."]])
  })

  it.each([
    ["in a team", [[idOf(1), idOf(1).toUpperCase()], []], [], "teams.0.1"],
    ["in two teams", [[idOf(1)], [idOf(1)]], [], "teams.1.0"],
    ["in the queue", [[idOf(1)], []], [idOf(1)], "queue.0"],
  ])("refuse a player repeated %s", (_where, teams, queue, field) => {
    expect(issuesOf(schema, { ...request, teams, queue })).toEqual([
      [field, "Este jogador está repetido."],
    ])
  })
})

describe("drawPreviewResponseSchema (RN-216, RN-220)", () => {
  it("accepts the teams with the summary", () => {
    expect(drawPreviewResponseSchema.parse(preview)).toEqual(preview)
  })

  it("accepts a summary without the attributes, and does not name them", () => {
    const visible = { averageElo: 1238.5, goalsPerMatch: 1.4 }
    const [team] = preview.teams
    const response = { ...preview, teams: [{ ...team, summary: visible }] }

    expect(
      Object.keys(
        drawPreviewResponseSchema.parse(response).teams[0]?.summary ?? {}
      )
    ).toEqual(["averageElo", "goalsPerMatch"])
  })

  it("needs to tell if the teams can be saved", () => {
    expect(
      issuesOf(drawPreviewResponseSchema, {
        ...preview,
        saveRefusal: undefined,
      })
    ).toHaveLength(1)
  })

  it.each([
    { code: "not_enough_players", missingPlayers: 1 },
    { code: "team_size", playersPerTeam: 5 },
    { code: "distributed_team_size", minPlayersPerTeam: 5 },
    { code: "saved_team_sizes", sizes: [4, 5] },
    { code: "queue_grew", maxQueued: 0 },
    { code: "goalkeeper_in_team" },
    { code: "invalid_teams" },
  ])("accepts the reason %j, with what its text needs", (saveRefusal) => {
    const parse = (reason: object) =>
      drawPreviewResponseSchema.safeParse({ ...preview, saveRefusal: reason })

    expect(parse(saveRefusal).data?.saveRefusal).toEqual(saveRefusal)
    expect(parse({ code: saveRefusal.code }).success).toBe(
      Object.keys(saveRefusal).length === 1
    )
  })

  it("drops the attributes of a player", () => {
    const leaking = { ...player, skill: "high", pace: "fast", userId: "pedro" }

    expect(
      drawPreviewResponseSchema.parse({ ...preview, queue: [leaking] }).queue
    ).toEqual([player])
  })
})

describe("notEnoughPlayersErrorSchema (RN-041)", () => {
  it("carries how many are missing", () => {
    const error = {
      code: "not_enough_players",
      message: "Faltam 3 jogadores.",
      details: { missingPlayers: 3 },
    }

    expect(notEnoughPlayersErrorSchema.parse(error)).toEqual(error)
    expect(
      notEnoughPlayersErrorSchema.safeParse({ ...error, details: {} }).success
    ).toBe(false)
  })
})
