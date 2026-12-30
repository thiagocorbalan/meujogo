import { describe, expect, it } from "vitest"
import type { NewPlayer, Player } from "../domain/player.js"
import { CreatePlayer } from "./create-player.js"
import { CreatePlayersBatch } from "./create-players-batch.js"

const now = new Date("2026-12-26T18:00:00Z")

const openGames = { playersChanged: () => {} }

class FakePlayers {
  readonly inserts: { groupId: string; players: readonly NewPlayer[] }[] = []

  async findInitialElo(groupId: string) {
    return groupId === "group_1" ? 1350 : 1200
  }

  async create(
    groupId: string,
    players: readonly NewPlayer[]
  ): Promise<Player[]> {
    this.inserts.push({ groupId, players })
    return players.map((player, index) => ({
      ...player,
      id: `player_${index}`,
      userId: null,
      avatarKey: null,
      removedAt: null,
    }))
  }
}

describe("CreatePlayer (RN-151, RN-215)", () => {
  it("starts with the ELO of the group settings, not rated", async () => {
    const players = new FakePlayers()

    const created = await new CreatePlayer(
      players,
      openGames,
      () => now
    ).execute({
      groupId: "group_1",
      player: { name: "Guga" },
    })

    expect(created).toMatchObject({
      id: "player_0",
      name: "Guga",
      elo: 1350,
      status: "active",
      attributesRatedAt: null,
    })
    expect(players.inserts.map(({ groupId }) => groupId)).toEqual(["group_1"])
  })

  it("is rated when the attributes come along", async () => {
    const created = await new CreatePlayer(
      new FakePlayers(),
      openGames,
      () => now
    ).execute({
      groupId: "group_1",
      player: { name: "Guga", skill: "medium" },
    })

    expect(created.attributesRatedAt).toEqual(now)
  })
})

describe("CreatePlayersBatch (UC-04 A1)", () => {
  it("creates one player per name in a single insert, repeated or not", async () => {
    const players = new FakePlayers()

    const created = await new CreatePlayersBatch(
      players,
      openGames,
      () => now
    ).execute({
      groupId: "group_1",
      names: ["Guga", "Lucão", "Guga"],
    })

    expect(created.map(({ name }) => name)).toEqual(["Guga", "Lucão", "Guga"])
    expect(created.every(({ elo }) => elo === 1350)).toBe(true)
    expect(created.every((player) => !player.attributesRatedAt)).toBe(true)
    expect(players.inserts).toHaveLength(1)
  })
})
