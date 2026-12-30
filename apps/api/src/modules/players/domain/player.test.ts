import { describe, expect, it } from "vitest"
import {
  changesGames,
  compareForRating,
  newPlayer,
  playerChanges,
  type Player,
} from "./player.js"

const now = new Date("2026-12-26T18:00:00Z")

describe("changesGames", () => {
  const previous: Player = {
    ...newPlayer({ name: "Gustavo" }, { initialElo: 1200, now }),
    id: "player_1",
    userId: null,
    avatarKey: null,
    removedAt: null,
  }
  const isTold = (changes: Partial<Player>) =>
    changesGames({ previous, current: { ...previous, ...changes } })

  it.each([
    { name: "Guga" },
    { nickname: "Guga" },
    { position: "goalkeeper" },
    { type: "guest" },
    { status: "inactive" },
  ] as const)("sees %o", (changes) => {
    expect(isTold(changes)).toBe(true)
  })

  it.each([
    {},
    {
      skill: "high",
      fieldPosition: "attack",
      pace: "fast",
      attributesRatedAt: now,
    },
  ] as const)("does not see %o", (changes) => {
    expect(isTold(changes)).toBe(false)
  })
})

describe("newPlayer (RN-151, RN-215)", () => {
  it("fills everything but the name", () => {
    expect(newPlayer({ name: "Guga" }, { initialElo: 1350, now })).toEqual({
      name: "Guga",
      nickname: null,
      position: "outfield",
      type: "regular",
      status: "active",
      elo: 1350,
      skill: "medium",
      fieldPosition: "midfield",
      pace: "medium",
      attributesRatedAt: null,
    })
  })

  it("keeps what the admin filled in", () => {
    const input = {
      name: "Gustavo",
      nickname: "Guga",
      position: "goalkeeper",
      type: "guest",
      skill: "high",
      fieldPosition: "defense",
      pace: "slow",
    } as const

    expect(newPlayer(input, { initialElo: 1200, now })).toEqual({
      ...input,
      status: "active",
      elo: 1200,
      attributesRatedAt: now,
    })
  })

  it.each([
    { skill: "medium" },
    { fieldPosition: "midfield" },
    { pace: "medium" },
  ] as const)(
    "is rated with only %j, even at the middle level",
    (attribute) => {
      const player = newPlayer(
        { name: "Guga", ...attribute },
        { initialElo: 1200, now }
      )

      expect(player.attributesRatedAt).toEqual(now)
    }
  )
})

describe("playerChanges (RN-215)", () => {
  it("does not rate the player when no attribute comes", () => {
    expect(
      playerChanges({ nickname: null, position: "goalkeeper" }, now)
    ).toEqual({ nickname: null, position: "goalkeeper" })
  })

  it.each([
    { skill: "medium" },
    { fieldPosition: "midfield" },
    { pace: "medium" },
  ] as const)("rates the player with %j", (attribute) => {
    expect(playerChanges(attribute, now)).toEqual({
      ...attribute,
      attributesRatedAt: now,
    })
  })
})

describe("compareForRating (UC-39)", () => {
  const playerNamed = (
    name: string,
    nickname: string | null,
    attributesRatedAt: Date | null
  ) => ({ id: name, name, nickname, attributesRatedAt })

  it("puts who is not rated first, then the shown name in Portuguese order", () => {
    const sorted = [
      playerNamed("Bruno", null, now),
      playerNamed("Zeca", "Alemão", now),
      playerNamed("Zico", null, null),
      playerNamed("Émerson", null, null),
      playerNamed("fábio", null, null),
      playerNamed("Abel", "Tatu", null),
      playerNamed("Edu", null, null),
    ].toSorted(compareForRating)

    expect(sorted.map(({ name, nickname }) => nickname ?? name)).toEqual([
      "Edu",
      "Émerson",
      "fábio",
      "Tatu",
      "Zico",
      "Alemão",
      "Bruno",
    ])
  })

  it("does not depend on the order received for equal names", () => {
    const one = { ...playerNamed("Guga", null, null), id: "1" }
    const two = { ...playerNamed("Guga", null, null), id: "2" }

    expect([two, one].toSorted(compareForRating)).toEqual([one, two])
  })
})
