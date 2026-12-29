import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { newPlayer, type Player, type PlayerRating } from "../domain/player.js"
import { RatePlayers } from "./rate-players.js"

const now = new Date("2026-12-26T18:00:00Z")

const MEDIUM = {
  skill: "medium",
  fieldPosition: "midfield",
  pace: "medium",
} as const
const HIGH = { skill: "high", fieldPosition: "attack", pace: "fast" } as const

class FakePlayers {
  readonly calls: unknown[][] = []

  constructor(private readonly names: ReadonlyMap<string, string>) {}

  async rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ): Promise<Player[] | null> {
    this.calls.push([groupId, ratings, attributesRatedAt])
    if (ratings.some(({ playerId }) => !this.names.has(playerId))) return null
    return ratings.map(({ playerId, ...attributes }) => ({
      ...newPlayer(
        { name: this.names.get(playerId) ?? "", ...attributes },
        { initialElo: 1200, now: attributesRatedAt }
      ),
      id: playerId,
      userId: null,
      avatarKey: null,
      removedAt: null,
    }))
  }
}

const group = () =>
  new FakePlayers(
    new Map([
      ["player_1", "Zeca"],
      ["player_2", "Ana"],
    ])
  )

describe("RatePlayers (UC-39, RN-215)", () => {
  it("saves the batch at once, with a single reading of the clock", async () => {
    const players = group()
    const ratings = [
      { playerId: "player_1", ...HIGH },
      { playerId: "player_2", ...MEDIUM },
    ]
    let readings = 0
    const clock = () => {
      readings += 1
      return now
    }

    const rated = await new RatePlayers(players, clock).execute({
      groupId: "group_1",
      ratings,
    })

    expect(players.calls).toEqual([["group_1", ratings, now]])
    expect(readings).toBe(1)
    expect(rated).toMatchObject([
      { name: "Ana", ...MEDIUM, attributesRatedAt: now },
      { name: "Zeca", ...HIGH, attributesRatedAt: now },
    ])
  })

  it("is not found when the group misses one of the players", async () => {
    await expect(
      new RatePlayers(group(), () => now).execute({
        groupId: "group_1",
        ratings: [
          { playerId: "player_1", ...HIGH },
          { playerId: "unknown", ...HIGH },
        ],
      })
    ).rejects.toBeInstanceOf(NotFoundError)
  })
})
