import { describe, expect, it } from "vitest"
import {
  closeSeasonRequestSchema,
  seasonClosingPreviewSchema,
  seasonListSchema,
  seasonRankingQuerySchema,
  seasonRankingSchema,
} from "./seasons.ts"

const SEASON = {
  id: "0199a0a0-0000-7000-8000-000000000001",
  name: "2026",
  startsOn: "2026-01-10",
  endsOn: null,
  status: "open",
  closedSessions: 3,
}

const STANDING = {
  position: 1,
  player: {
    id: "0199a0a0-0000-7000-8000-000000000002",
    name: "Pedro",
    nickname: null,
    avatarUrl: null,
    position: "outfield",
    type: "regular",
    elo: 1200,
    isMe: true,
  },
  points: 4,
  matches: 2,
  wins: 1,
  draws: 1,
  losses: 0,
  pointsRate: 4 / 6,
  goals: 2,
}

const nameErrors = (nextName: unknown) =>
  closeSeasonRequestSchema
    .safeParse({ nextName })
    .error?.issues.map(({ message }) => message)

describe("closeSeasonRequestSchema (RN-130)", () => {
  it.each([
    ["  2027 ", "2027"],
    ["a", "a"],
    ["🔥".repeat(40), "🔥".repeat(40)],
    ["Verão\n2027", "Verão 2027"],
  ])("takes %j as %j", (nextName, clean) => {
    expect(closeSeasonRequestSchema.parse({ nextName })).toEqual({
      nextName: clean,
    })
  })

  it.each([undefined, null, 2027, "", "   ", "\u200b", "\u2800"])(
    "asks for a name that shows: %j",
    (nextName) => {
      expect(nameErrors(nextName)).toEqual(["Dá um nome para a temporada."])
    }
  )

  it("refuses more than 40 characters", () => {
    expect(nameErrors("a".repeat(41))).toEqual([
      "O nome da temporada tem no máximo 40 caracteres.",
    ])
  })
})

describe("seasonRankingQuerySchema (RN-037)", () => {
  it.each([
    [{}, false],
    [{ includeGuests: "false" }, false],
    [{ includeGuests: "true" }, true],
  ])("reads %j as %s", (query, includeGuests) => {
    expect(seasonRankingQuerySchema.parse(query)).toEqual({ includeGuests })
  })

  it.each(["", "1", "yes", ["true", "true"]])("refuses %j", (includeGuests) => {
    expect(seasonRankingQuerySchema.safeParse({ includeGuests }).success).toBe(
      false
    )
  })
})

describe("season responses", () => {
  it("list the seasons, open or closed", () => {
    const list = {
      seasons: [SEASON, { ...SEASON, status: "closed", endsOn: "2026-12-20" }],
    }

    expect(seasonListSchema.parse(list)).toEqual(list)
  })

  it.each([null, [], [STANDING.player.id]])(
    "rank the players with the champions %j",
    (champions) => {
      const ranking = { standings: [STANDING], champions }

      expect(seasonRankingSchema.parse(ranking)).toEqual(ranking)
    }
  )

  it.each([null, "session_in_progress", "season_without_sessions"])(
    "preview the closing blocked by %j",
    (blockedBy) => {
      const preview = {
        champions: [STANDING],
        topScorers: [{ player: STANDING.player, goals: 2 }],
        sessions: 1,
        matches: 2,
        goals: 5,
        movingSessions: 1,
        suggestedName: "2027",
        blockedBy,
      }

      expect(seasonClosingPreviewSchema.parse(preview)).toEqual(preview)
    }
  )
})
