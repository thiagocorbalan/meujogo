import { describe, expect, it } from "vitest"
import {
  closeSessionRequestSchema,
  closingPreviewSchema,
  sessionResultSchema,
} from "./closing.ts"
import { MAX_DRAW_TEAMS } from "./draw.ts"

const TEAM_ID = "3f0c2b1e-8a4d-4c6f-9b7e-00000000000a"

const standing = {
  teamId: TEAM_ID,
  position: 1,
  points: 4,
  matches: 3,
  wins: 1,
  draws: 1,
  losses: 1,
  goalsFor: 3,
  goalsAgainst: 5,
  goalDifference: -2,
}

const player = {
  id: "3f0c2b1e-8a4d-4c6f-9b7e-000000000002",
  name: "Pedro Souza",
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1184,
  isMe: false,
}

const preview = { standings: [standing], champions: [TEAM_ID] }

const result = {
  ...preview,
  elo: [{ ...player, before: 1200, after: 1184, delta: -16 }],
  closedAt: "2026-12-30T01:00:00.000Z",
}

const PRIVATE = { skill: "high", userId: "pedro", attributesRatedAt: null }

describe("closingPreviewSchema", () => {
  it("accepts the preview with and without who is not rated (RN-221)", () => {
    const forAdmin = { ...preview, unratedPlayers: [player] }

    expect(closingPreviewSchema.parse(preview)).toEqual(preview)
    expect(closingPreviewSchema.parse(forAdmin)).toEqual(forAdmin)
  })

  it("drops the attributes (RN-216)", () => {
    expect(
      closingPreviewSchema.parse({
        ...preview,
        unratedPlayers: [{ ...player, ...PRIVATE }],
      }).unratedPlayers
    ).toEqual([player])
  })

  it.each([
    { champions: [] },
    { champions: ["amarelo"] },
    { standings: [{ ...standing, position: 0 }] },
    { standings: [{ ...standing, wins: -1 }] },
    { unratedPlayers: null },
  ])("refuses %j", (change) => {
    expect(
      closingPreviewSchema.safeParse({ ...preview, ...change }).success
    ).toBe(false)
  })
})

describe("sessionResultSchema", () => {
  it("accepts the result, without who is not rated nor the attributes", () => {
    expect(sessionResultSchema.parse(result)).toEqual(result)
    expect(
      sessionResultSchema.parse({
        ...result,
        elo: [{ ...result.elo[0], ...PRIVATE }],
        unratedPlayers: [player],
      })
    ).toEqual(result)
  })

  it.each([
    { elo: [{ ...player, before: 1200, after: 1184, delta: -15.6 }] },
    { closedAt: null },
  ])("refuses %j", (change) => {
    expect(
      sessionResultSchema.safeParse({ ...result, ...change }).success
    ).toBe(false)
  })
})

describe("closeSessionRequestSchema", () => {
  const issuesOf = (request: unknown) =>
    closeSessionRequestSchema
      .safeParse(request)
      .error?.issues.map(({ path, message }) => [path.join("."), message])

  it("keeps only the standings of the preview", () => {
    expect(closeSessionRequestSchema.parse(preview)).toEqual({
      standings: [standing],
    })
  })

  it.each([
    [{}, "standings"],
    [{ standings: [null] }, "standings.0"],
    [{ standings: [{ ...standing, teamId: "amarelo" }] }, "standings.0.teamId"],
    [{ standings: [{ ...standing, points: "4" }] }, "standings.0.points"],
    [{ standings: [{ ...standing, wins: -1 }] }, "standings.0.wins"],
    [
      { standings: [{ ...standing, goalDifference: 0.5 }] },
      "standings.0.goalDifference",
    ],
  ])("refuses %j", (request, path) => {
    expect(issuesOf(request)).toEqual([[path, "Classificação inválida."]])
  })

  it("answers once to more teams than there can be", () => {
    const junk = Array.from({ length: MAX_DRAW_TEAMS + 1 }, () => null)
    expect(issuesOf({ standings: junk })).toEqual([
      ["standings", "Classificação inválida."],
    ])
  })
})
