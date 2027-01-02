import { describe, expect, it } from "vitest"
import { hallOfFameQuerySchema, hallOfFameSchema } from "./hall-of-fame.ts"

const SEASON_ID = "0199a0a0-0000-7000-8000-00000000000a"

const player = {
  id: "0199a0a0-0000-7000-8000-000000000002",
  ...{ name: "Pedro", nickname: null, avatarUrl: null },
  ...{ position: "outfield", type: "regular", elo: 1200, isMe: true },
}

const session = {
  id: "0199a0a0-0000-7000-8000-000000000003",
  startsAt: "2026-07-15T22:00:00.000Z",
  champions: [
    {
      team: {
        id: "0199a0a0-0000-7000-8000-000000000004",
        ...{ name: "Time Amarelo", colorName: "Amarelo", colorHex: "#FFD60A" },
      },
      players: [player],
    },
  ],
  championPhotoUrl: null,
}

const hall = {
  season: {
    ...{ id: SEASON_ID, name: "2026", startsOn: "2026-01-10" },
    ...{ endsOn: "2026-12-20", status: "closed", closedSessions: 1 },
  },
  seasonChampions: [{ player, value: 1 }],
  sessions: [session],
}

describe("hallOfFameQuerySchema", () => {
  it.each([
    [{}, {}],
    [{ season: SEASON_ID.toUpperCase() }, { season: SEASON_ID }],
  ])("reads %j as %j", (query, read) => {
    expect(hallOfFameQuerySchema.parse(query)).toEqual(read)
  })

  it.each(["", "2026", [SEASON_ID, SEASON_ID]])("refuses %j", (season) => {
    expect(hallOfFameQuerySchema.safeParse({ season }).success).toBe(false)
  })
})

describe("hallOfFameSchema", () => {
  it.each([
    hall,
    { ...hall, seasonChampions: null, sessions: [] },
    { ...hall, seasonChampions: [] },
  ])("accepts %j", (answer) => {
    expect(hallOfFameSchema.parse(answer)).toEqual(answer)
  })

  it("drops what is private of a player and the key of the photo (RN-216)", () => {
    const exposed = { ...player, skill: "high", email: "pedro@example.com" }
    const [champion] = session.champions

    expect(
      hallOfFameSchema.parse({
        ...hall,
        seasonChampions: [{ player: exposed, value: 1 }],
        sessions: [
          {
            ...{ ...session, championPhotoKey: "a.webp" },
            champions: [{ ...champion, players: [exposed] }],
          },
        ],
      })
    ).toEqual(hall)
  })

  it("refuses a session without a champion", () => {
    const sessions = [{ ...session, champions: [] }]

    expect(hallOfFameSchema.safeParse({ ...hall, sessions }).success).toBe(
      false
    )
  })
})
